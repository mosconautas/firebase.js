import { Auth, IToken } from "@mosconautas/auth";
import { Id } from "@mosconautas/crypto";
import { either } from "@mosconautas/either";
import { Auth as Client } from "firebase-admin/auth";

export class FirebaseToken implements IToken<Auth | null> {
    constructor(protected readonly _client: Client) {}

    public async verify(token: string): Promise<Auth | null> {
        const auth = await either(async () => {
            const decoded = await this._client.verifyIdToken(token);

            return new Auth({
                id: new Id(decoded.uid),
                name: decoded.name,
                email: decoded.email,
                picture: decoded.picture,
                phoneNumber: decoded.phone_number,
                permissions: decoded.permissions,
                claims: decoded.claims,
                roles: decoded.roles,
            });
        });

        if (auth.isRight()) {
            return auth.value;
        }

        return null;
    }

    public async encode(auth: Auth): Promise<{ accessToken: string; refreshToken: string }> {
        const token = await this._client.createCustomToken(auth.id.toString(), {
            name: auth.name,
            roles: Array.from(auth.roles),
            claims: auth.claims,
            permissions: Array.from(auth.permissions),
        });

        return {
            accessToken: token,
            refreshToken: "",
        };
    }
}
