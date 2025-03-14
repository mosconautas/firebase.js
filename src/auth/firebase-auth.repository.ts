import { Auth } from "@mosconautas/auth";
import { PrimitiveCoerce } from "@mosconautas/coercion";
import { IMapper, IMapperWrapper } from "@mosconautas/data";
import { Filter, FilterMany, FilterPage, IRepository, Page, RepositoryBase, Where } from "@mosconautas/database";
import { either } from "@mosconautas/either";
import { Auth as Client, UserIdentifier, UserRecord } from "firebase-admin/auth";

export class FirebaseAuthRepository extends RepositoryBase<Auth, UserRecord> implements IRepository<Auth> {
    constructor(
        protected readonly _mapper: IMapper<Auth, UserRecord> & IMapperWrapper<Auth, UserRecord>,
        protected readonly _client: Client
    ) {
        super(_mapper);
    }

    public async find(filter?: FilterMany<Auth> | undefined): Promise<Auth[]> {
        if (!filter?.where) {
            return [];
        }

        const identifiers: UserIdentifier[] = filter.where.flatMap(([field, , value]) => {
            const values = PrimitiveCoerce.instance.toArray(value);

            const identifiers = values.map((val) => {
                if (field === "id") {
                    return { uid: val };
                }

                if (field === "email") {
                    return { email: val };
                }

                if (field === "phoneNumber") {
                    return { phoneNumber: val };
                }

                return null;
            });

            return identifiers.filter(Boolean) as UserIdentifier[];
        });

        if (identifiers.length === 0) {
            return [];
        }

        return await this._client
            .getUsers(identifiers)
            .then(({ users }) => Promise.all(users.map((user) => this._toEntity(user))));
    }

    public async findOne(filter: Filter<Auth> & { where: Where<Auth> }): Promise<Auth | null> {
        for (const where of filter.where) {
            const field = where[0];

            if (field === "id") {
                const userOrError = await either(() =>
                    this._client.getUser(where[2]).then((user) => this._toEntity(user))
                );
                if (userOrError.isRight()) {
                    return userOrError.value;
                }
            }

            if (field === "email") {
                const userOrError = await either(() =>
                    this._client.getUserByEmail(where[2]).then((user) => this._toEntity(user))
                );
                if (userOrError.isRight()) {
                    return userOrError.value;
                }
            }

            if (field === "phoneNumber") {
                const userOrError = await either(() =>
                    this._client.getUserByPhoneNumber(where[2]).then((user) => this._toEntity(user))
                );

                if (userOrError.isRight()) {
                    return userOrError.value;
                }
            }
        }

        return null;
    }

    public async findById(id: string | number): Promise<Auth | null>;
    public async findById(ids: (string | number)[]): Promise<Auth[]>;
    public async findById(ids: unknown): Promise<Auth[] | Auth | null> {
        if (Array.isArray(ids)) {
            return this.find({ where: [["id" as any, "in", ids]] });
        }

        return await this.findOne({ where: [["id" as any, "==", ids]] });
    }

    public async paginate(filter?: FilterPage<Auth> | undefined): Promise<Page<Auth>> {
        const list = await this._client.listUsers(filter?.pageSize, filter?.pageToken);

        return {
            data: await Promise.all(list.users.map((user) => this._toEntity(user))),
            total: -1,
            pageToken: list.pageToken,
        };
    }

    public async insert(entity: Auth, context?: object): Promise<{ inserted: boolean; entity: Auth }> {
        const user = await this._client.createUser({
            uid: entity.id,
            email: entity.email ?? undefined,
            password: entity.password ?? undefined,
            displayName: entity.name ?? undefined,
            phoneNumber: entity.phoneNumber ?? undefined,
            photoURL: entity.picture?.toString(),
        });

        await this._client.setCustomUserClaims(user.uid, {
            roles: Array.from(entity.roles),
            permissions: Array.from(entity.permissions),
        });

        return {
            inserted: true,
            entity: await this._toEntity(user),
        };
    }

    public async update(entity: Auth, context?: object): Promise<{ updated: boolean; entity: Auth }> {
        const user = await this._client.updateUser(entity.id, {
            email: entity.email ?? undefined,
            password: entity.password ?? undefined,
            displayName: entity.name ?? undefined,
            phoneNumber: entity.phoneNumber ?? undefined,
            photoURL: entity.picture?.toString(),
        });

        await this._client.setCustomUserClaims(user.uid, {
            roles: Array.from(entity.roles),
            permissions: Array.from(entity.permissions),
        });

        return {
            updated: true,
            entity: await this._toEntity(user),
        };
    }

    public async save(entity: Auth, context?: any): Promise<{ saved: boolean; entity: Auth }> {
        const auth = await this.findOne({
            where: [
                ["id", "==", entity.id],
                ["email", "==", entity.email],
                ["phoneNumber", "==", entity.phoneNumber],
            ],
        });

        if (auth === null) {
            return await this.insert(entity).then(({ entity }) => {
                return {
                    saved: true,
                    entity: entity,
                };
            });
        }

        const update = new Auth({
            id: auth.id,
            name: entity.name ?? auth.name,
            email: entity.email ?? auth.email,
            picture: entity.picture ?? auth.picture,
            password: entity.password ?? auth.password,
            permissions: entity.permissions ?? auth.permissions,
            phoneNumber: entity.phoneNumber ?? auth.phoneNumber,
            roles: entity.roles ?? auth.roles,
        });

        return await this.update(update).then(({ entity }) => {
            return {
                saved: true,
                entity: entity,
            };
        });
    }

    public async delete(entity: Auth): Promise<{ deleted: boolean; entity: Auth }> {
        return await this.deleteById(entity.id).then((deleted) => {
            return {
                entity: entity,
                deleted: deleted,
            };
        });
    }

    public async deleteById(id: string | number): Promise<boolean>;
    public async deleteById(ids: Array<string | number>): Promise<boolean[]>;
    public async deleteById(ids: string | number | Array<string | number>): Promise<boolean | boolean[]> {
        if (Array.isArray(ids)) {
            return await this._client.deleteUsers(ids.map((id) => id.toString())).then(({ errors }) => {
                return ids.map((id, index) => {
                    if (errors.some((error) => error.index === index)) {
                        return false;
                    }

                    return true;
                });
            });
        }

        return await this._client.deleteUser(ids.toString()).then(() => {
            return true;
        });
    }
}
