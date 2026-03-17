import { Auth } from "@mosconautas/auth";
import { PrimitiveCoerce } from "@mosconautas/coercion";
import { IMapper, IMapperWrapper } from "@mosconautas/data";
import { Filter, FilterMany, FilterPage, IRepository, Page, Predicate, RepositoryBase } from "@mosconautas/database";
import { either } from "@mosconautas/either";
import { Auth as Client, UserIdentifier, UserRecord } from "firebase-admin/auth";

export class FirebaseAuthRepository extends RepositoryBase<Auth, UserRecord> implements IRepository<Auth> {
    constructor(
        _mapper: IMapper<Auth, UserRecord> & IMapperWrapper<Auth, UserRecord>,
        protected readonly _client: Client,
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

    public async findOne(filter: Filter<Auth> & { where: Predicate<Auth> }): Promise<Auth | null> {
        for (const where of filter.where) {
            const field = where[0];

            if (field === "id") {
                const userOrError = await either(() =>
                    this._client.getUser(where[2]).then((user) => this._toEntity(user)),
                );
                if (userOrError.isRight()) {
                    return userOrError.value;
                }
            }

            if (field === "email") {
                const userOrError = await either(() =>
                    this._client.getUserByEmail(where[2]).then((user) => this._toEntity(user)),
                );
                if (userOrError.isRight()) {
                    return userOrError.value;
                }
            }

            if (field === "phoneNumber") {
                const userOrError = await either(() =>
                    this._client.getUserByPhoneNumber(where[2]).then((user) => this._toEntity(user)),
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

    public async count(filter?: Filter<Auth<object>> | undefined): Promise<number> {
        throw new Error(
            "Method not implemented. The Firebase Admin SDK does not provide a direct way to count users. You may need to iterate through all users, which can be very expensive for a large number of users.",
        );
    }

    public async insert(entity: Auth, context?: any): Promise<{ inserted: boolean; entity: Auth }>;
    public async insert(entities: Auth[], context?: any): Promise<{ inserted: boolean; entity: Auth }[]>;
    public async insert(
        entityOrList: Auth | Auth[],
        context?: object,
    ): Promise<{ inserted: boolean; entity: Auth } | { inserted: boolean; entity: Auth }[]> {
        if (Array.isArray(entityOrList)) {
            return await Promise.all(entityOrList.map((entity) => this.insert(entity, context)));
        }

        await this._client.createUser({
            uid: entityOrList.id,
            email: entityOrList.email ?? undefined,
            password: entityOrList.password ?? undefined,
            displayName: entityOrList.name ?? undefined,
            phoneNumber: entityOrList.phoneNumber ?? undefined,
            photoURL: entityOrList.picture?.toString(),
        });

        await this._setClaims(entityOrList);

        return {
            inserted: true,
            entity: entityOrList,
        };
    }

    public async update(entity: Auth, context?: any): Promise<{ updated: boolean; entity: Auth }>;
    public async update(entities: Auth[], context?: any): Promise<{ updated: boolean; entity: Auth }[]>;
    public async update(
        entityOrList: Auth | Auth[],
        context?: object,
    ): Promise<{ updated: boolean; entity: Auth } | { updated: boolean; entity: Auth }[]> {
        if (Array.isArray(entityOrList)) {
            return await Promise.all(entityOrList.map((entity) => this.update(entity, context)));
        }

        await this._client.updateUser(entityOrList.id, {
            email: entityOrList.email ?? undefined,
            password: entityOrList.password ?? undefined,
            displayName: entityOrList.name ?? undefined,
            phoneNumber: entityOrList.phoneNumber ?? undefined,
            photoURL: entityOrList.picture?.toString(),
        });

        await this._setClaims(entityOrList);

        return {
            updated: true,
            entity: entityOrList,
        };
    }

    public async set(
        predicate: Predicate<Auth<object>>,
        schema: Record<keyof Auth<object>, any>,
        context?: any,
    ): Promise<{ updated: boolean; total: number }> {
        const users = await this.find({ where: predicate });

        if (users.length === 0) {
            return { updated: false, total: 0 };
        }

        const updatedUsers = await Promise.all(
            users.map((user) => {
                const entity = new Auth({
                    id: user.id,
                    name: schema.name ?? user.name,
                    email: schema.email ?? user.email,
                    picture: schema.picture ?? user.picture,
                    password: schema.password ?? user.password,
                    permissions: schema.permissions ?? user.permissions,
                    phoneNumber: schema.phoneNumber ?? user.phoneNumber,
                    roles: schema.roles ?? user.roles,
                    claims: schema.claims ?? user.claims,
                });

                return this.update(entity).then(({ entity }) => entity);
            }),
        );

        return { updated: true, total: updatedUsers.length };
    }

    public async save(entity: Auth, context?: any): Promise<{ saved: boolean; entity: Auth }>;
    public async save(entities: Auth[], context?: any): Promise<{ saved: boolean; entity: Auth }[]>;
    public async save(
        entityOrList: Auth | Auth[],
        context?: any,
    ): Promise<{ saved: boolean; entity: Auth } | { saved: boolean; entity: Auth }[]> {
        if (Array.isArray(entityOrList)) {
            return await Promise.all(entityOrList.map((entity) => this.save(entity, context)));
        }

        const auth = await this.findOne({
            where: [
                ["id", "==", entityOrList.id],
                ["email", "==", entityOrList.email],
                ["phoneNumber", "==", entityOrList.phoneNumber],
            ],
        });

        if (auth === null) {
            return await this.insert(entityOrList).then(({ entity }) => {
                return {
                    saved: true,
                    entity: entity,
                };
            });
        }

        const update = new Auth({
            id: auth.id,
            name: entityOrList.name ?? auth.name,
            email: entityOrList.email ?? auth.email,
            picture: entityOrList.picture ?? auth.picture,
            password: entityOrList.password ?? auth.password,
            permissions: entityOrList.permissions ?? auth.permissions,
            phoneNumber: entityOrList.phoneNumber ?? auth.phoneNumber,
            roles: entityOrList.roles ?? auth.roles,
            claims: entityOrList.claims ?? auth.claims,
        });

        return await this.update(update).then(({ entity }) => {
            return {
                saved: true,
                entity: entity,
            };
        });
    }

    public async delete(predicate: Predicate<Auth>): Promise<{ total: number }> {
        const users = await this.find({ where: predicate });

        if (users.length === 0) {
            return { total: 0 };
        }

        const { errors } = await this._client.deleteUsers(users.map((user) => user.id));

        if (errors.length > 0) {
            throw new Error("Failed to delete some users");
        }

        return { total: users.length };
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

    protected async _setClaims(entity: Auth) {
        await this._client.setCustomUserClaims(entity.id, {
            ...entity.claims,
            roles: Array.from(entity.roles),
            permissions: Array.from(entity.permissions),
        });
    }
}
