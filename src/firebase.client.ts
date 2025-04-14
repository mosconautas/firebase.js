import { App, AppOptions, cert, Credential, initializeApp, ServiceAccount } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getMessaging } from "firebase-admin/messaging";
import { getStorage } from "firebase-admin/storage";
import { Agent } from "node:http";

export class FirebaseClient {
    private static _instance: FirebaseClient;
    public static get instance() {
        if (!FirebaseClient._instance) {
            FirebaseClient._instance = new FirebaseClient(null);
        }

        return FirebaseClient._instance;
    }

    public readonly name: string | null;

    private _app: App | null;
    public get app() {
        if (!this._app) {
            throw new Error("Firebase is not initialized or not installed dependencies 'firebase-admin'");
        }

        return this._app;
    }

    public get auth() {
        return getAuth(this.app);
    }

    public get messaging() {
        return getMessaging(this.app);
    }

    public get storage() {
        return getStorage(this.app);
    }

    constructor(name: string | null) {
        this.name = name;

        this._app = null;
    }

    public async initialize(options?: AppOptions) {
        this._app = initializeApp(options, this.name ?? undefined);
    }

    public cert(serviceAccountPathOrObject: string | ServiceAccount, httpAgent?: Agent): Credential {
        return cert(serviceAccountPathOrObject);
    }
}
