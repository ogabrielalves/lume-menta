import { useEffect, useState } from "react";
import * as connectionService from "@/services/connectionService";
import type { CassandraSettings } from "@/types/generated/CassandraSettings";
import type { ConnectionParams } from "@/types/generated/ConnectionParams";
import type { Consistency } from "@/types/generated/Consistency";
import type { SavedConnection } from "@/types/generated/SavedConnection";
import type { SshSettings } from "@/types/generated/SshSettings";
import { DEFAULT_CONNECTION_COLOR } from "@/utils/constants";
import { DEFAULT_SSH_PORT, getEngineInfo } from "@/utils/engines";
import type { DatabaseEngine } from "@/utils/engines";
import { isMysql } from "@/utils/sql";
import type { SshAuthMethod } from "@/types/generated/SshAuthMethod";

export type ConnectionFormValues = {
  host: string;
  port: string;
  user: string;
  password: string;
  database: string;
  shouldShowAllDatabases: boolean;
  isSslEnabled: boolean;
  shouldRejectUnauthorized: boolean;
  name: string;
  color: string;
  shouldSavePassword: boolean;
  isReadOnly: boolean;
  tags: string[];
  isSshEnabled: boolean;
  sshHost: string;
  sshPort: string;
  sshUser: string;
  sshAuthMethod: SshAuthMethod;
  sshPrivateKeyPath: string;
  sshSecret: string;
  consistency: Consistency;
  datacenter: string;
  caCertificatePath: string;
  clientCertificatePath: string;
  clientKeyPath: string;
};

export type SetConnectionValue = <Key extends keyof ConnectionFormValues>(
  key: Key,
  value: ConnectionFormValues[Key],
) => void;

function buildInitialValues(
  engine: DatabaseEngine,
  editing: SavedConnection | null,
  prefill: Partial<ConnectionParams> | null,
): ConnectionFormValues {
  return {
    host: prefill?.host ?? editing?.host ?? "localhost",
    port: String(prefill?.port ?? editing?.port ?? getEngineInfo(engine).defaultPort),
    user: prefill?.user ?? editing?.user ?? "",
    password: prefill?.password ?? "",
    database: prefill?.database ?? editing?.database ?? "",
    shouldShowAllDatabases: isMysql(engine) && !prefill?.database && editing?.database === "",
    isSslEnabled: prefill?.isSslEnabled ?? editing?.isSslEnabled ?? false,
    shouldRejectUnauthorized:
      prefill?.shouldRejectUnauthorized ?? editing?.shouldRejectUnauthorized ?? true,
    name: editing?.name ?? "",
    color: editing?.color ?? DEFAULT_CONNECTION_COLOR,
    shouldSavePassword: editing?.shouldSavePassword ?? true,
    isReadOnly: editing?.isReadOnly ?? false,
    tags: editing?.tags ?? [],
    isSshEnabled: prefill?.ssh?.isEnabled ?? editing?.ssh.isEnabled ?? false,
    sshHost: prefill?.ssh?.host ?? editing?.ssh.host ?? "",
    sshPort: String(prefill?.ssh?.port ?? editing?.ssh.port ?? DEFAULT_SSH_PORT),
    sshUser: prefill?.ssh?.user ?? editing?.ssh.user ?? "",
    sshAuthMethod: prefill?.ssh?.authMethod ?? editing?.ssh.authMethod ?? "password",
    sshPrivateKeyPath: prefill?.ssh?.privateKeyPath ?? editing?.ssh.privateKeyPath ?? "",
    sshSecret: "",
    consistency: editing?.cassandra.consistency ?? "localQuorum",
    datacenter: editing?.cassandra.datacenter ?? "",
    caCertificatePath: editing?.cassandra.caCertificatePath ?? "",
    clientCertificatePath: editing?.cassandra.clientCertificatePath ?? "",
    clientKeyPath: editing?.cassandra.clientKeyPath ?? "",
  };
}

export function useConnectionForm(
  engine: DatabaseEngine,
  editing: SavedConnection | null,
  prefill: Partial<ConnectionParams> | null,
) {
  const [values, setValues] = useState(() => buildInitialValues(engine, editing, prefill));
  const [id] = useState(() => editing?.id ?? crypto.randomUUID());
  const editingId = editing?.id;

  useEffect(() => {
    if (!editingId) return;

    let wasCancelled = false;

    connectionService
      .getConnectionSecrets(editingId)
      .then((secrets) => {
        if (wasCancelled) return;

        setValues((previous) => ({
          ...previous,
          password: previous.password || secrets.password,
          sshSecret: previous.sshSecret || secrets.sshSecret,
        }));
      })
      .catch(() => undefined);

    return () => {
      wasCancelled = true;
    };
  }, [editingId]);

  function setValue<Key extends keyof ConnectionFormValues>(
    key: Key,
    value: ConnectionFormValues[Key],
  ) {
    setValues((previous) => ({ ...previous, [key]: value }));
  }

  function toSshSettings(): SshSettings {
    return {
      isEnabled: values.isSshEnabled,
      host: values.sshHost.trim(),
      port: Number(values.sshPort) || DEFAULT_SSH_PORT,
      user: values.sshUser.trim(),
      authMethod: values.sshAuthMethod,
      privateKeyPath: values.sshPrivateKeyPath.trim(),
    };
  }

  function toCassandraSettings(): CassandraSettings {
    return {
      consistency: values.consistency,
      datacenter: values.datacenter.trim(),
      caCertificatePath: values.caCertificatePath.trim(),
      clientCertificatePath: values.clientCertificatePath.trim(),
      clientKeyPath: values.clientKeyPath.trim(),
    };
  }

  function toParams(): ConnectionParams {
    return {
      engine,
      ssh: toSshSettings(),
      sshSecret: values.sshSecret,
      host: values.host.trim(),
      port: Number(values.port) || getEngineInfo(engine).defaultPort,
      user: values.user.trim(),
      password: values.password,
      database: values.shouldShowAllDatabases ? "" : values.database.trim(),
      isSslEnabled: values.isSslEnabled,
      shouldRejectUnauthorized: values.shouldRejectUnauthorized,
      isReadOnly: values.isReadOnly,
      cassandra: toCassandraSettings(),
    };
  }

  function toSavedConnection(): SavedConnection {
    const params = toParams();

    return {
      id,
      name: values.name.trim() || params.host,
      color: values.color,
      engine,
      host: params.host,
      port: params.port,
      user: params.user,
      database: params.database,
      isSslEnabled: params.isSslEnabled,
      shouldRejectUnauthorized: params.shouldRejectUnauthorized,
      isReadOnly: params.isReadOnly,
      shouldSavePassword: values.shouldSavePassword,
      ssh: params.ssh,
      tags: values.tags,
      cassandra: params.cassandra,
      lastUsedAt: editing?.lastUsedAt ?? null,
      lastSizeBytes: editing?.lastSizeBytes ?? null,
    };
  }

  return { id, values, setValue, toParams, toSavedConnection };
}
