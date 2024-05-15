import type { CollectionReference, Query, WhereFilterOp, WriteBatch } from "@google-cloud/firestore";
import { FirestoreCoerce } from "@mosconautas/coercion";
import {
    RepositoryBase,
    type Conditions,
    type Filter,
    type FilterMany,
    type FilterPage,
    type IReadRepository,
    type IUnitOfWork,
    type IWriteRepository,
    type Page,
} from "@mosconautas/database";
import { FirestoreMapper } from "./firestore-mapper";

export class FirestoreRepository<T extends { id: string }, S extends object>
    extends RepositoryBase
    implements IReadRepository<T>, IWriteRepository<T>
{
    constructor(
        protected readonly _mapper: FirestoreMapper<T, S>,
        protected readonly _collection: CollectionReference<S>,
        protected readonly _unitOfWork?: IUnitOfWork<WriteBatch>
    ) {
        super();

        if (!(_mapper instanceof FirestoreMapper)) {
            throw new Error("Mapper must be an instance of FirestoreMapper");
        }
    }

    public async find(filter?: FilterMany<T>): Promise<T[]> {
        const pageSize = filter?.pageSize ? Math.min(filter?.pageSize, 100) : 50;
        const snapshot = await this._filter(this._collection.limit(pageSize), filter).get();
        if (snapshot.empty) {
            return [];
        }

        return await Promise.all(
            snapshot.docs.map((doc) => this._mapper.toEntity(FirestoreCoerce.instance.toPlainObject<S>(doc)))
        );
    }

    public async findById(id: string | number): Promise<T | null>;
    public async findById(ids: Array<string | number>): Promise<T[]>;
    public async findById(ids: string | number | Array<string | number>): Promise<T | null | T[]> {
        if (Array.isArray(ids)) {
            return this.find({ where: [["id", "in", ids]] });
        }

        return await this.findOne({ where: [["id", "==", ids]] });
    }

    public async findOne(filter: Filter<T>): Promise<T | null> {
        const snapshot = await this._filter(this._collection.limit(1), filter).get();

        if (snapshot.empty) {
            return null;
        }

        return await this._mapper.toEntity(FirestoreCoerce.instance.toPlainObject<S>(snapshot.docs[0]));
    }

    public async paginate(input?: FilterPage<T>): Promise<Page<T>> {
        const page = Number.isNaN(input?.page) ? 0 : input?.page ?? 0;
        const pageSize = Math.min(Number.isNaN(input?.pageSize) ? 50 : input?.pageSize ?? 50, 100);

        let query = this._collection.limit(pageSize);
        if (page > 0) {
            query = query.offset(pageSize * page);
        }

        const snapshot = await this._filter(query, {
            where: input?.where ?? [],
            orderBy: input?.orderBy ?? [],
        }).get();

        return {
            total: snapshot.size,
            data: await Promise.all(
                snapshot.docs.map((doc) => this._mapper.toEntity(FirestoreCoerce.instance.toPlainObject<S>(doc)))
            ),
        };
    }

    public async create(entity: T, context?: object): Promise<{ created: boolean; entity: T }> {
        const schema = await this._mapper.toJSON(entity, context);

        if (this._unitOfWork?.isInitialized) {
            this._unitOfWork.transaction.create(this._collection.doc(entity.id.toString()), schema);

            return { created: true, entity: entity };
        }

        return await this._collection
            .doc(entity.id.toString())
            .create(schema)
            .then((result) => ({
                entity: entity,
                created: result.writeTime !== null,
            }));
    }

    public async update(entity: T, context?: object): Promise<{ updated: boolean; entity: T }> {
        const schema = await this._mapper.toJSON(entity, context);

        if (this._unitOfWork?.isInitialized) {
            this._unitOfWork.transaction.update(this._collection.doc(entity.id.toString()), schema);

            return { updated: true, entity: entity };
        }

        return await this._collection
            .doc(entity.id.toString())
            .update(schema)
            .then((result) => ({
                entity: entity,
                updated: result.writeTime !== null,
            }));
    }

    public async delete(entity: T): Promise<{ deleted: boolean; entity: T }> {
        const deleted = await this.deleteById(entity.id);

        return {
            entity: entity,
            deleted: deleted,
        };
    }

    public async deleteById(id: string | number): Promise<boolean>;
    public async deleteById(ids: Array<string | number>): Promise<boolean[]>;
    public async deleteById(ids: string | number | Array<string | number>): Promise<boolean | boolean[]> {
        if (Array.isArray(ids)) {
            return await Promise.all(ids.map((i) => this._deleteById(i)));
        }

        return await this._deleteById(ids);
    }

    protected async _deleteById(id: string | number): Promise<boolean> {
        if (this._unitOfWork?.isInitialized) {
            this._unitOfWork.transaction.delete(this._collection.doc(id.toString()), {
                exists: true,
            });

            return true;
        }

        return await this._collection
            .doc(id.toString())
            .delete({ exists: true })
            .then((result) => result.writeTime !== null);
    }

    protected _filter(query: Query, filter?: Filter<T>) {
        if (filter?.where) {
            for (const [key, operation, value] of filter.where) {
                if (operation === "like") {
                    query = query
                        .orderBy(this._mapper.wrapIdentifier<string>(key))
                        .startAt(value)
                        .endAt(`${value}\uf8ff`);
                    continue;
                }

                // biome-ignore lint/style/noParameterAssign: <explanation>
                query = query.where(...this._convertConditionToOperation(key, operation, value));
            }
        }

        if (filter?.orderBy) {
            for (const [key, order] of filter.orderBy) {
                // biome-ignore lint/style/noParameterAssign: <explanation>
                query = query.orderBy(this._mapper.wrapIdentifier<string>(key), order);
            }
        }

        return query;
    }

    protected _convertConditionToOperation(
        key: keyof T,
        operation: Conditions,
        value: any
    ): [string, WhereFilterOp, any] {
        switch (operation) {
            case "=":
            case "==":
                return [this._mapper.wrapIdentifier(key), "==", value];
            case "!=":
                return [this._mapper.wrapIdentifier(key), "!=", value];
            case "<":
                return [this._mapper.wrapIdentifier(key), "<", value];
            case "<=":
                return [this._mapper.wrapIdentifier(key), "<=", value];
            case ">":
                return [this._mapper.wrapIdentifier(key), ">", value];
            case ">=":
                return [this._mapper.wrapIdentifier(key), ">=", value];
            case "in":
                return [this._mapper.wrapIdentifier(key), "in", value];
            case "not-in":
                return [this._mapper.wrapIdentifier(key), "not-in", value];
            case "contains":
                return [this._mapper.wrapIdentifier(key), "array-contains", value];
            default:
                throw new Error(`Invalid operation ${operation}`);
        }
    }
}
