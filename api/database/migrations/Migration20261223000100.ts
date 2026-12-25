import { Migration } from '@mikro-orm/migrations';

export class Migration20261223000100 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `create table "user_passkeys" (
        "id" uuid not null,
        "created_at" timestamptz not null,
        "updated_at" timestamptz not null,
        "user_id" uuid not null,
        "credential_id" text not null,
        "public_key" text not null,
        "counter" integer not null default 0,
        "transports" jsonb null,
        "device_label" varchar(100) null,
        "last_used_at" timestamptz null,
        constraint "user_passkeys_pkey" primary key ("id")
      );`,
    );
    this.addSql(
      `alter table "user_passkeys"
        add constraint "user_passkeys_user_id_foreign"
        foreign key ("user_id")
        references "users" ("id")
        on update cascade
        on delete cascade;`,
    );
    this.addSql(
      `create unique index "user_passkeys_credential_id_unique"
        on "user_passkeys" ("credential_id");`,
    );
    this.addSql(
      `create index "user_passkeys_user_id_index"
        on "user_passkeys" ("user_id");`,
    );

    this.addSql(
      `create table "webauthn_challenges" (
        "id" uuid not null,
        "created_at" timestamptz not null,
        "updated_at" timestamptz not null,
        "challenge" text not null,
        "type" text check ("type" in ('registration', 'authentication')) not null,
        "user_id" uuid null,
        "expires_at" timestamptz not null,
        "consumed_at" timestamptz null,
        constraint "webauthn_challenges_pkey" primary key ("id")
      );`,
    );
    this.addSql(
      `alter table "webauthn_challenges"
        add constraint "webauthn_challenges_user_id_foreign"
        foreign key ("user_id")
        references "users" ("id")
        on update cascade
        on delete cascade;`,
    );
    this.addSql(
      `create index "webauthn_challenges_expires_at_index"
        on "webauthn_challenges" ("expires_at");`,
    );
    this.addSql(
      `create index "webauthn_challenges_user_id_index"
        on "webauthn_challenges" ("user_id");`,
    );
  }

  override async down(): Promise<void> {
    this.addSql('drop table if exists "webauthn_challenges" cascade;');
    this.addSql('drop table if exists "user_passkeys" cascade;');
  }
}
