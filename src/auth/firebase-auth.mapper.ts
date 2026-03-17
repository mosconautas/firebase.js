import { Auth } from "@mosconautas/auth";
import { Id } from "@mosconautas/crypto";
import { MapperBase } from "@mosconautas/data";
import { CamelCaseConverter } from "@mosconautas/text";
import { UserRecord } from "firebase-admin/auth";

export class FirebaseAuthMapper extends MapperBase<Auth, UserRecord> {
    constructor() {
        super(CamelCaseConverter);
    }

    public toEntity(schema: UserRecord, context?: object): Auth | Promise<Auth> {
        return new Auth({
            id: new Id(schema.uid),
            email: schema.email,
            name: schema.displayName,
            phoneNumber: schema.phoneNumber,
            picture: schema.photoURL,
            roles: schema.customClaims?.roles,
            permissions: schema.customClaims?.permissions,
            claims: schema.customClaims,
        });
    }

    public toJSON(entity: Auth, context?: object): UserRecord | Promise<UserRecord> {
        throw new Error("Method not implemented.");
    }
}
