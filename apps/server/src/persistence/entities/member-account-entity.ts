import { EntitySchema } from "@mikro-orm/core";

export class MemberAccountEntity {
  memberId!: string;
  userId!: string;
}

export const memberAccountSchema = new EntitySchema({
  class: MemberAccountEntity,
  tableName: "member_accounts",
  properties: {
    memberId: { type: "string", primary: true, fieldName: "member_id" },
    userId: { type: "uuid", fieldName: "user_id", unique: true },
  },
});
