import { Auth } from "@mosconautas/auth";
import { Id } from "@mosconautas/crypto";
import { Where } from "@mosconautas/database";
import { FirebaseAuthRepository } from "../../src/auth/firebase-auth.repository";

function makeClient() {
    return {
        getUser: jest.fn(),
        getUserByEmail: jest.fn(),
        getUserByPhoneNumber: jest.fn(),
        getUsers: jest.fn(),
    };
}

function makeMapper() {
    return {
        toEntity: jest.fn(async (record: any) => new Auth({ id: new Id(record.uid), email: record.email ?? null })),
        toJSON: jest.fn(),
        wrapIdentifier: jest.fn((key: string) => key),
        unwrapIdentifier: jest.fn((key: string) => key),
    };
}

describe("FirebaseAuthRepository", () => {
    it("findOne resolves an object-shaped Where.equals('email', ...) condition via getUserByEmail", async () => {
        const client = makeClient();
        client.getUserByEmail.mockResolvedValue({ uid: "user-1", email: "a@test.com" });
        const repository = new FirebaseAuthRepository(makeMapper() as any, client as any);

        const found = await repository.findOne({ where: [Where.equals("email", "a@test.com")] });

        expect(client.getUserByEmail).toHaveBeenCalledWith("a@test.com");
        expect(found?.id.value).toBe("user-1");
    });

    it("findOne resolves an object-shaped Where.equals('phoneNumber', ...) condition via getUserByPhoneNumber", async () => {
        const client = makeClient();
        client.getUserByPhoneNumber.mockResolvedValue({ uid: "user-2", email: null });
        const repository = new FirebaseAuthRepository(makeMapper() as any, client as any);

        const found = await repository.findOne({ where: [Where.equals("phoneNumber", "+5511999999999")] });

        expect(client.getUserByPhoneNumber).toHaveBeenCalledWith("+5511999999999");
        expect(found?.id.value).toBe("user-2");
    });

    it("findOne returns null when no condition matches and never throws", async () => {
        const client = makeClient();
        client.getUserByEmail.mockRejectedValue(new Error("not found"));
        const repository = new FirebaseAuthRepository(makeMapper() as any, client as any);

        const found = await repository.findOne({ where: [Where.equals("email", "missing@test.com")] });

        expect(found).toBeNull();
    });

    it("find resolves an object-shaped Where.equals('id', ...) condition via getUsers", async () => {
        const client = makeClient();
        client.getUsers.mockResolvedValue({ users: [{ uid: "user-3", email: null }] });
        const repository = new FirebaseAuthRepository(makeMapper() as any, client as any);

        const found = await repository.find({ where: [Where.equals("id", "user-3")] });

        expect(client.getUsers).toHaveBeenCalledWith([{ uid: "user-3" }]);
        expect(found).toHaveLength(1);
        expect(found[0].id.value).toBe("user-3");
    });

    it("delete (which calls find under the hood) does not throw with an object-shaped predicate", async () => {
        const client = makeClient();
        client.getUsers.mockResolvedValue({ users: [{ uid: "user-4", email: null }] });
        client.deleteUsers = jest.fn().mockResolvedValue({ errors: [] });
        const repository = new FirebaseAuthRepository(makeMapper() as any, client as any);

        const result = await repository.delete([Where.equals("id", "user-4")]);

        expect(result).toEqual({ total: 1 });
        expect(client.deleteUsers).toHaveBeenCalledWith(["user-4"]);
    });

    it("findById still works (builds its own tuple-free identifier lookup)", async () => {
        const client = makeClient();
        client.getUser.mockResolvedValue({ uid: "user-5", email: null });
        const repository = new FirebaseAuthRepository(makeMapper() as any, client as any);

        const found = await repository.findById("user-5");

        expect(client.getUser).toHaveBeenCalledWith("user-5");
        expect(found?.id.value).toBe("user-5");
    });
});
