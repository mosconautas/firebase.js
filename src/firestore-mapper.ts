import { MapperBase } from "@mosconautas/data";

export abstract class FirestoreMapper<Entity extends object, Schema extends object> extends MapperBase<
	Entity,
	Schema
> {}
