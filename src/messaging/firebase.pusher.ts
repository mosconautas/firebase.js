import { IPusher, Message } from "@mosconautas/push";
import { Messaging } from "firebase-admin/messaging";

export class FirebasePusher implements IPusher {
    constructor(private readonly _client: Messaging) {}

    public async send(token: string, message: Message): Promise<string> {
        return await this._client.send({
            data: message.data,
            token: token,
            notification: message.notification,
        });
    }

    public async each(messages: Array<Message & { token: string }>): Promise<string[]> {
        const { responses } = await this._client.sendEach(
            messages.map((message) => ({
                data: message.data,
                token: message.token,
                notification: message.notification,
            }))
        );

        return responses.map((response) => response.messageId).filter(Boolean) as string[];
    }

    public async multicast(tokens: string[], message: Message): Promise<string[]> {
        const { responses } = await this._client.sendEachForMulticast({
            data: message.data,
            tokens: tokens,
            notification: message.notification,
        });

        return responses.map((response) => response.messageId).filter(Boolean) as string[];
    }
}
