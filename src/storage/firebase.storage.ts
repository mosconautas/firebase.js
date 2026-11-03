import { DownloadOptions, IStorage, SignedOptions, StorageBase, UploadOptions } from "@mosconautas/storage";
import { getDownloadURL, Storage } from "firebase-admin/storage";
import { File } from "node:buffer";
import { Readable } from "node:stream";
import { finished } from "node:stream/promises";
import { ReadableStream } from "node:stream/web";

export class FirebaseStorage extends StorageBase implements IStorage {
    constructor(private readonly _client: Storage) {
        super();
    }

    public async upload(path: string, file: File, options?: UploadOptions): Promise<URL>;
    public async upload(
        path: string,
        stream: ReadableStream,
        options: UploadOptions & { contentType: string }
    ): Promise<URL>;
    public async upload(path: string, fileOrStream: File | ReadableStream, options?: UploadOptions): Promise<URL> {
        const file = this._client.bucket().file(path);

        if (fileOrStream instanceof File) {
            return await file
                .save(fileOrStream.stream(), {
                    gzip: true,
                    public: options?.visibility === "public",
                    resumable: true,
                    contentType: fileOrStream.type,
                    metadata: {
                        mimeType: fileOrStream.type,
                        cacheControl: options?.visibility === "public" ? "public, max-age=31536000" : undefined,
                    },
                })
                .then(() => new URL(file.publicUrl()));
        }

        const writable = file.createWriteStream({
            gzip: true,
            public: options?.visibility === "public",
            resumable: true,
            contentType: options?.contentType,
            metadata: {
                contentType: options?.contentType,
                cacheControl: options?.visibility === "public" ? "public, max-age=31536000" : undefined,
            },
        });

        return await finished(Readable.fromWeb(fileOrStream).pipe(writable)).then(() => {
            return new URL(file.publicUrl());
        });
    }

    public download(path: string, options: DownloadOptions<"file">): Promise<File>;
    public download(path: string, options: DownloadOptions<"stream">): ReadableStream;
    public download(path: string, options: DownloadOptions<"buffer">): Promise<Buffer>;
    public download(
        path: string,
        options: DownloadOptions<"file" | "buffer" | "stream">
    ): Promise<File | Buffer> | ReadableStream {
        if (options.response === "stream") {
            return Readable.toWeb(this._client.bucket().file(path).createReadStream());
        }

        const file = this._client.bucket().file(path);
        return file.download().then(([buffer]) => {
            if (options.response === "buffer") {
                return buffer;
            }

            return new File([buffer], file.name, {
                type: file.metadata.contentType,
            });
        });
    }

    public async downloadURL(path: string): Promise<URL> {
        return new URL(await getDownloadURL(this._client.bucket().file(path)));
    }

    public async signedURL(path: string, options: SignedOptions): Promise<URL> {
        const file = this._client.bucket().file(path);

        const response = await file.getSignedUrl({
            action: options.action,
            expires: Date.now() + (options.duration?.inMilliseconds ?? 15 * 60 * 1000), // 15 minutes
            contentType: options.contentType,
        });

        return new URL(response[0]);
    }

    public async delete(path: string): Promise<boolean> {
        const file = this._client.bucket().file(path);

        if (!(await file.exists().then(([exists]) => exists))) {
            return false;
        }

        return await file.delete().then(() => true);
    }
}
