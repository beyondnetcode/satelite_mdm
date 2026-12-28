import { serverAddresses, type Broker, type ServerAddress } from './broker-target.ts';
import { CATALOG, entityEvent, entityRemoval, fieldKind, type DatasetField, type FieldKind } from './connection-catalog.ts';
import {
  brokerDestinations,
  brokerOf,
  changesUrl,
  datasetFields,
  datasetUrl,
  usesWebhook,
  type ConnectionDraft,
  type ConnectionTarget,
  type EntityDataset,
} from './data-connection.ts';

/**
 * Ejemplos de cómo configurar y usar una conexión desde el sistema del tenant (prototipo). Usan la biblioteca estándar de cada
 * lenguaje —para leer del bróker del tenant, su cliente habitual—, leen la clave del entorno y tipan cada entidad con sus campos visibles. Las
 * direcciones son de ejemplo: el token y el borde son el diseño de PADR-SSM-006, y la firma, la de Standard Webhooks (PADR-SSM-008 D4).
 */
export const LANGUAGES = ['csharp', 'typescript', 'javascript', 'python', 'curl'] as const;
export type Language = (typeof LANGUAGES)[number];

const TOKEN_URL = 'https://auth.example.com/oauth/token';
/** El grupo con el que el sistema del tenant lee de su Kafka: es suyo y lo puede cambiar. */
const READER_GROUP = 'mdm-projection';

/** cURL no recibe webhooks ni habla el protocolo de un bróker. */
export function languagesFor(draft: ConnectionDraft): readonly Language[] {
  return usesWebhook(draft) || brokerOf(draft) !== null ? LANGUAGES.filter((language) => language !== 'curl') : LANGUAGES;
}

/** Qué poner en lugar de cada valor que el ejemplo no puede saber. */
export interface EnvironmentPlaceholders {
  readonly secret: string;
  /** El usuario con el que el sistema del tenant lee de su bróker, que no es el que usa MDM para escribir. */
  readonly reader: string;
  readonly password: string;
}

const PREFIXES: Readonly<Record<Broker, string>> = { kafka: 'KAFKA', rabbitmq: 'RABBITMQ' };

/** Las variables de entorno que necesita el ejemplo. La clave no se muestra: solo quien la guardó la tiene. */
export function environmentText(connection: ConnectionTarget, { secret: placeholder, reader, password }: EnvironmentPlaceholders, edge: string | null = null): string {
  const broker = brokerOf(connection);
  if (broker !== null) return `${PREFIXES[broker]}_USER=${reader}\n${PREFIXES[broker]}_PASSWORD=${password}`;
  if (usesWebhook(connection)) return `MDM_WEBHOOK_SECRET=${placeholder}`;
  // Con el borde de demostración encendido, las direcciones son las suyas.
  const addresses = edge === null ? '' : `MDM_URL=${edge}\n`;
  return `${addresses}MDM_CLIENT_ID=${connection.id}\nMDM_CLIENT_SECRET=${placeholder}`;
}

/** El tipo de cada campo en el código. Lo que lleva datos dentro (una dirección, una lista de roles…) se deja como JSON. */
const TYPESCRIPT_TYPES: Readonly<Record<FieldKind, string>> = {
  text: 'string',
  'text?': 'string | null',
  number: 'number',
  'number?': 'number | null',
  flag: 'boolean',
  'flag?': 'boolean | null',
  texts: 'string[]',
  'texts?': 'string[] | null',
  objects: 'Record<string, unknown>[]',
  'objects?': 'Record<string, unknown>[] | null',
  object: 'Record<string, unknown>',
  'object?': 'Record<string, unknown> | null',
};
const CSHARP_TYPES: Readonly<Record<FieldKind, string>> = {
  text: 'string',
  'text?': 'string?',
  number: 'decimal',
  'number?': 'decimal?',
  flag: 'bool',
  'flag?': 'bool?',
  texts: 'string[]',
  'texts?': 'string[]?',
  objects: 'JsonElement[]',
  'objects?': 'JsonElement[]?',
  object: 'JsonElement',
  'object?': 'JsonElement?',
};

const modelOf = ({ entity }: EntityDataset): string => CATALOG[entity].model;
const eventOf = ({ entity }: EntityDataset): string => entityEvent(entity);
const removalOf = ({ entity }: EntityDataset): string => entityRemoval(entity);
/** La dirección de su RabbitMQ, que es una sola. */
const rabbitAddress = (draft: ConnectionDraft): ServerAddress => serverAddresses(draft.broker.servers)?.[0] ?? { host: '', port: 0 };
/** Nombre de la lista de una entidad en el código: `businessPartnerList`. */
const listOf = (dataset: EntityDataset): string => `${modelOf(dataset).charAt(0).toLowerCase()}${modelOf(dataset).slice(1)}List`;
/** Nombre de una entidad en Python: `filling_site`. */
const snakeOf = (dataset: EntityDataset): string => modelOf(dataset).replaceAll(/(?<!^)[A-Z]/g, '_$&').toLowerCase();
const pascal = (field: string): string => field.charAt(0).toUpperCase() + field.slice(1);
const lines = (...parts: ReadonlyArray<string | false>): string => parts.filter((part) => part !== false).join('\n');

/* ---------- TypeScript y JavaScript (Node 20 o posterior) ---------- */

function nodeModel(dataset: EntityDataset): string {
  const fields = datasetFields(dataset).map((field) => `  ${field}: ${TYPESCRIPT_TYPES[fieldKind(dataset.entity, field)]};`);
  return lines(`interface ${modelOf(dataset)} {`, '  id: string;', '  version: number;', ...fields, '}', '');
}

/** Reparte cada cambio por su tipo; los que no conoce los ignora. */
function nodeApply(draft: ConnectionDraft, typed: boolean): string {
  return lines(
    `async function apply(change${typed ? ': Change' : ''}) {`,
    ...draft.datasets.flatMap((dataset) => [
      `  if (change.type === "${eventOf(dataset)}") await save${modelOf(dataset)}(change.data);`,
      `  if (change.type === "${removalOf(dataset)}") await remove${modelOf(dataset)}(change.data);`,
    ]),
    '}',
    '',
  );
}

type NodeReceiver = (draft: ConnectionDraft, typed: boolean, models: string) => string;

/** El programa que espera los cambios; `null` si es el sistema quien los pide a MDM. */
function nodeReceiver(draft: ConnectionDraft): NodeReceiver | null {
  const broker = brokerOf(draft);
  if (broker !== null) return broker === 'kafka' ? nodeKafka : nodeRabbit;
  return usesWebhook(draft) ? nodeWebhook : null;
}

/** El Result de MDM: bien o mal, el mismo cuerpo de JSON. Solo una respuesta ajena a MDM (un proxy, por ejemplo) llega sin él. */
function nodeRead(typed: boolean): string {
  const t = (annotation: string): string => (typed ? annotation : '');
  return lines(
    typed && 'interface BrokenRule {\n  property: string;\n  code: string;\n  message: string;\n}\n',
    typed && 'type Failure = { isSuccess: false; code: string; status: number; detail?: string; transactionId?: string; brokenRules?: BrokenRule[] };',
    typed && 'type Result<T> = { isSuccess: true; code: string; transactionId: string; items: T[]; nextCursor: string | null; hasMore: boolean } | Failure;\n',
    `async function read${t('<T>')}(url${t(': string')})${t(': Promise<Result<T>>')} {`,
    '  const response = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });',
    '  const isJson = /json/.test(response.headers.get("content-type") ?? "");',
    '  if (!isJson) return { isSuccess: false, code: `http.${response.status}`, status: response.status };',
    `  return ${typed ? '(await response.json()) as Result<T>' : 'await response.json()'};`,
    '}',
    '',
    `function report({ code, detail, transactionId, brokenRules }${t(': Failure')}) {`,
    '  console.error(code, detail, transactionId, brokenRules);',
    '}',
    '',
  );
}

function nodeSnippet(draft: ConnectionTarget, typed: boolean): string {
  const t = (annotation: string): string => (typed ? annotation : '');
  const models = lines(...draft.datasets.map(nodeModel));
  const change = lines(
    'interface Removed {',
    '  id: string;',
    '  version: number;',
    '}',
    '',
    'type Change =',
    ...draft.datasets.map((dataset, index) => `  | { type: "${eventOf(dataset)}"; data: ${modelOf(dataset)} }\n  | { type: "${removalOf(dataset)}"; data: Removed }${index === draft.datasets.length - 1 ? ';' : ''}`),
    '',
  );
  const receive = nodeReceiver(draft);
  if (receive !== null) return receive(draft, typed, lines(models, change));
  const token = lines(
    'const credentials = Buffer.from(`${process.env.MDM_CLIENT_ID}:${process.env.MDM_CLIENT_SECRET}`).toString("base64");',
    `const tokenResponse = await fetch("${TOKEN_URL}", {`,
    '  method: "POST",',
    '  headers: { Authorization: `Basic ${credentials}` },',
    '  body: new URLSearchParams({ grant_type: "client_credentials" }),',
    '});',
    'if (!tokenResponse.ok) throw new Error(`Token: ${tokenResponse.status}`);',
    `const { access_token: token } = ${typed ? '(await tokenResponse.json()) as { access_token: string }' : 'await tokenResponse.json()'};`,
    '',
  );
  if (draft.consumption === 'api') {
    return lines(
      typed && models,
      token,
      nodeRead(typed),
      ...draft.datasets.flatMap((dataset) => [
        `const ${listOf(dataset)} = await read${t(`<${modelOf(dataset)}>`)}("${datasetUrl(dataset)}");`,
        `if (${listOf(dataset)}.isSuccess) console.log(${listOf(dataset)}.items);`,
        `else report(${listOf(dataset)});`,
      ]),
    );
  }
  return lines(
    typed && models,
    typed && change,
    token,
    nodeRead(typed),
    nodeApply(draft, typed),
    `let cursor${t(': string | null')} = await loadCursor();`,
    'do {',
    `  const url = new URL("${changesUrl()}");`,
    '  if (cursor !== null) url.searchParams.set("cursor", cursor);',
    `  const page = await read${t('<Change>')}(url.href);`,
    '  if (!page.isSuccess) {',
    '    report(page);',
    '    break;',
    '  }',
    '  for (const change of page.items) await apply(change);',
    '  cursor = page.nextCursor;',
    '  if (cursor !== null) await saveCursor(cursor);',
    '} while (cursor !== null);',
  );
}

const quotedList = (names: readonly string[], indent: string): readonly string[] => names.map((name) => `${indent}"${name}",`);

function nodeKafka(draft: ConnectionDraft, typed: boolean, models: string): string {
  return lines(
    'import Confluent from "@confluentinc/kafka-javascript";',
    '',
    typed && models,
    nodeApply(draft, typed),
    'const consumer = new Confluent.KafkaJS.Kafka().consumer({',
    `  "bootstrap.servers": "${draft.broker.servers}",`,
    '  "security.protocol": "sasl_ssl",',
    `  "sasl.mechanisms": "${draft.broker.mechanism}",`,
    '  "sasl.username": process.env.KAFKA_USER,',
    '  "sasl.password": process.env.KAFKA_PASSWORD,',
    `  "group.id": "${READER_GROUP}",`,
    '  "auto.offset.reset": "earliest",',
    '});',
    'await consumer.connect();',
    'await consumer.subscribe({',
    '  topics: [',
    ...quotedList(brokerDestinations(draft), '    '),
    '  ],',
    '});',
    'await consumer.run({',
    '  eachMessage: async ({ message }) => {',
    `    if (message.value !== null) await apply(JSON.parse(message.value.toString())${typed ? ' as Change' : ''});`,
    '  },',
    '});',
  );
}

function nodeRabbit(draft: ConnectionDraft, typed: boolean, models: string): string {
  const { host, port } = rabbitAddress(draft);
  return lines(
    'import { connect } from "amqplib";',
    '',
    typed && models,
    nodeApply(draft, typed),
    'const connection = await connect({',
    '  protocol: "amqps",',
    `  hostname: "${host}",`,
    `  port: ${String(port)},`,
    `  vhost: "${draft.broker.virtualHost}",`,
    '  username: process.env.RABBITMQ_USER,',
    '  password: process.env.RABBITMQ_PASSWORD,',
    '});',
    'const channel = await connection.createChannel();',
    'await channel.prefetch(1);',
    'const queues = [',
    ...quotedList(brokerDestinations(draft), '  '),
    '];',
    'for (const queue of queues) {',
    '  await channel.consume(queue, async (message) => {',
    '    if (message === null) return;',
    `    await apply(JSON.parse(message.content.toString())${typed ? ' as Change' : ''});`,
    '    channel.ack(message);',
    '  });',
    '}',
  );
}

function nodeWebhook(draft: ConnectionDraft, typed: boolean, models: string): string {
  const t = (annotation: string): string => (typed ? annotation : '');
  return lines(
    'import { createHmac, timingSafeEqual } from "node:crypto";',
    'import { createServer } from "node:http";',
    '',
    typed && models,
    'const secret = process.env.MDM_WEBHOOK_SECRET;',
    'if (!secret) throw new Error("MDM_WEBHOOK_SECRET");',
    'const key = Buffer.from(secret.replace("whsec_", ""), "base64");',
    '',
    `function isAuthentic(id${t(': string')}, timestamp${t(': string')}, body${t(': string')}, signatures${t(': string')})${t(': boolean')} {`,
    '  const age = Math.abs(Date.now() / 1000 - Number(timestamp));',
    '  if (!(age <= 300)) return false;',
    '  const expected = createHmac("sha256", key).update(`${id}.${timestamp}.${body}`).digest();',
    '  return signatures.split(" ").some((signature) => {',
    '    const [version, value = ""] = signature.split(",");',
    '    const received = Buffer.from(value, "base64");',
    '    return version === "v1" && received.length === expected.length && timingSafeEqual(received, expected);',
    '  });',
    '}',
    '',
    nodeApply(draft, typed),
    'createServer(async (request, response) => {',
    `  const chunks${t(': Buffer[]')} = [];`,
    '  for await (const chunk of request) chunks.push(chunk);',
    '  const body = Buffer.concat(chunks).toString("utf8");',
    `  const header = (name${t(': string')}) => String(request.headers[name] ?? "");`,
    '  if (!isAuthentic(header("webhook-id"), header("webhook-timestamp"), body, header("webhook-signature"))) {',
    '    response.writeHead(401).end();',
    '    return;',
    '  }',
    '  try {',
    `    await apply(JSON.parse(body)${t(' as Change')});`,
    '    response.writeHead(204).end();',
    '  } catch (error) {',
    '    console.error(error);',
    '    response.writeHead(500).end();',
    '  }',
    '}).listen(8080);',
  );
}

/* ---------- C# (.NET 8 o posterior) ---------- */

/** Con pocos campos, el modelo cabe en una línea; con más, uno por línea. */
const INLINE_PROPERTIES = 6;

const csharpType = (dataset: EntityDataset, field: DatasetField): string => CSHARP_TYPES[fieldKind(dataset.entity, field)];

function csharpModels(draft: ConnectionDraft, extra: readonly string[]): string {
  const models = draft.datasets.map((dataset) => {
    const properties = ['string Id', 'long Version', ...datasetFields(dataset).map((field) => `${csharpType(dataset, field)} ${pascal(field)}`)];
    const list = properties.length > INLINE_PROPERTIES ? `\n    ${properties.join(',\n    ')}` : properties.join(', ');
    return `record ${modelOf(dataset)}(${list});`;
  });
  return lines(...models, ...extra);
}

const usesJson = (draft: ConnectionDraft): boolean => draft.datasets.some((dataset) => datasetFields(dataset).some((field) => csharpType(dataset, field).startsWith('JsonElement')));

/** Reparte cada cambio por su tipo; los que no conoce los ignora. */
function csharpApply(draft: ConnectionDraft): string {
  return lines(
    'async Task ApplyAsync(Change change)',
    '{',
    '    switch (change.Type)',
    '    {',
    ...draft.datasets.flatMap((dataset) => [`        case "${eventOf(dataset)}":`, `            await Save${modelOf(dataset)}Async(change.Data.Deserialize<${modelOf(dataset)}>(json)!);`, '            break;', `        case "${removalOf(dataset)}":`, `            await Remove${modelOf(dataset)}Async(change.Data.Deserialize<Removed>(json)!);`, '            break;']),
    '    }',
    '}',
    '',
  );
}

const CSHARP_JSON = 'var json = new JsonSerializerOptions(JsonSerializerDefaults.Web);';
const CSHARP_CHANGE = 'record Change(string Type, JsonElement Data);\nrecord Removed(string Id, long Version);';

const CSHARP_READ: readonly string[] = [
  'async Task<Result<T>> ReadAsync<T>(string url)',
  '{',
  '    using var response = await http.GetAsync(url);',
  '    var status = (int)response.StatusCode;',
  '    var isJson = response.Content.Headers.ContentType?.MediaType?.EndsWith("json") ?? false;',
  '    if (!isJson) return new(false, $"http.{status}", Status: status);',
  '    return (await response.Content.ReadFromJsonAsync<Result<T>>())!;',
  '}',
  '',
  'void Report<T>(Result<T> result)',
  '{',
  '    Console.Error.WriteLine($"{result.Code}: {result.Detail} ({result.TransactionId})");',
  '    foreach (var rule in result.BrokenRules ?? []) Console.Error.WriteLine($"{rule.Property}: {rule.Code}, {rule.Message}");',
  '}',
  '',
];
const CSHARP_RESULT: readonly string[] = [
  'record BrokenRule(string Property, string Code, string Message);',
  'record Result<T>(bool IsSuccess, string Code, string? TransactionId = null, T[]? Items = null, string? NextCursor = null,',
  '    bool HasMore = false, int? Status = null, string? Detail = null, BrokenRule[]? BrokenRules = null);',
];

function csharpSnippet(draft: ConnectionTarget): string {
  if (usesWebhook(draft)) return csharpWebhook(draft);
  const broker = brokerOf(draft);
  if (broker === 'kafka') return csharpKafka(draft);
  if (broker === 'rabbitmq') return csharpRabbit(draft);
  const token = [
    'using System.Net.Http.Headers;',
    'using System.Net.Http.Json;',
    'using System.Text;',
    ...(draft.consumption === 'api' && !usesJson(draft) ? [] : ['using System.Text.Json;']),
    'using System.Text.Json.Serialization;',
    '',
    'using var http = new HttpClient();',
    'var id = Environment.GetEnvironmentVariable("MDM_CLIENT_ID");',
    'var secret = Environment.GetEnvironmentVariable("MDM_CLIENT_SECRET");',
    `using var tokenRequest = new HttpRequestMessage(HttpMethod.Post, "${TOKEN_URL}")`,
    '{',
    '    Content = new FormUrlEncodedContent(new Dictionary<string, string> { ["grant_type"] = "client_credentials" }),',
    '};',
    'tokenRequest.Headers.Authorization = new("Basic", Convert.ToBase64String(Encoding.UTF8.GetBytes($"{id}:{secret}")));',
    'using var tokenResponse = await http.SendAsync(tokenRequest);',
    'tokenResponse.EnsureSuccessStatusCode();',
    'var token = await tokenResponse.Content.ReadFromJsonAsync<Token>();',
    'http.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", token!.AccessToken);',
    '',
  ];
  const tokenRecord = 'record Token([property: JsonPropertyName("access_token")] string AccessToken);';
  if (draft.consumption === 'api') {
    return lines(
      ...token,
      ...draft.datasets.flatMap((dataset) => [
        `var ${listOf(dataset)} = await ReadAsync<${modelOf(dataset)}>("${datasetUrl(dataset)}");`,
        `if (!${listOf(dataset)}.IsSuccess) Report(${listOf(dataset)});`,
        `foreach (var item in ${listOf(dataset)}.Items ?? []) Console.WriteLine(item);`,
      ]),
      '',
      ...CSHARP_READ,
      csharpModels(draft, [...CSHARP_RESULT, tokenRecord]),
    );
  }
  return lines(
    ...token,
    CSHARP_JSON,
    'var cursor = await LoadCursorAsync();',
    'do',
    '{',
    '    var query = cursor is null ? "" : $"?cursor={Uri.EscapeDataString(cursor)}";',
    `    var page = await ReadAsync<Change>($"${changesUrl()}{query}");`,
    '    if (!page.IsSuccess)',
    '    {',
    '        Report(page);',
    '        break;',
    '    }',
    '    foreach (var change in page.Items ?? []) await ApplyAsync(change);',
    '    cursor = page.NextCursor;',
    '    if (cursor is not null) await SaveCursorAsync(cursor);',
    '} while (cursor is not null);',
    '',
    ...CSHARP_READ,
    csharpApply(draft),
    csharpModels(draft, [CSHARP_CHANGE, ...CSHARP_RESULT, tokenRecord]),
  );
}

const CSHARP_MECHANISMS = { 'SCRAM-SHA-512': 'ScramSha512', 'SCRAM-SHA-256': 'ScramSha256', PLAIN: 'Plain' } as const;

function csharpKafka(draft: ConnectionDraft): string {
  return lines(
    'using System.Text.Json;',
    'using Confluent.Kafka;',
    '',
    'var config = new ConsumerConfig',
    '{',
    `    BootstrapServers = "${draft.broker.servers}",`,
    '    SecurityProtocol = SecurityProtocol.SaslSsl,',
    `    SaslMechanism = SaslMechanism.${CSHARP_MECHANISMS[draft.broker.mechanism]},`,
    '    SaslUsername = Environment.GetEnvironmentVariable("KAFKA_USER"),',
    '    SaslPassword = Environment.GetEnvironmentVariable("KAFKA_PASSWORD"),',
    `    GroupId = "${READER_GROUP}",`,
    '    AutoOffsetReset = AutoOffsetReset.Earliest,',
    '    EnableAutoCommit = false,',
    '};',
    CSHARP_JSON,
    '',
    'using var consumer = new ConsumerBuilder<string, string?>(config).Build();',
    'consumer.Subscribe(',
    '[',
    ...quotedList(brokerDestinations(draft), '    '),
    ']);',
    'while (true)',
    '{',
    '    var result = consumer.Consume();',
    '    if (result.Message.Value is { } value) await ApplyAsync(JsonSerializer.Deserialize<Change>(value, json)!);',
    '    consumer.Commit(result);',
    '}',
    '',
    csharpApply(draft),
    csharpModels(draft, [CSHARP_CHANGE]),
  );
}

function csharpRabbit(draft: ConnectionDraft): string {
  const { host, port } = rabbitAddress(draft);
  return lines(
    'using System.Text.Json;',
    'using RabbitMQ.Client;',
    'using RabbitMQ.Client.Events;',
    '',
    'var factory = new ConnectionFactory',
    '{',
    `    HostName = "${host}",`,
    `    Port = ${String(port)},`,
    `    VirtualHost = "${draft.broker.virtualHost}",`,
    '    UserName = Environment.GetEnvironmentVariable("RABBITMQ_USER")!,',
    '    Password = Environment.GetEnvironmentVariable("RABBITMQ_PASSWORD")!,',
    `    Ssl = new SslOption { Enabled = true, ServerName = "${host}" },`,
    '};',
    CSHARP_JSON,
    '',
    'await using var connection = await factory.CreateConnectionAsync();',
    'await using var channel = await connection.CreateChannelAsync();',
    'await channel.BasicQosAsync(0, 1, false);',
    'var consumer = new AsyncEventingBasicConsumer(channel);',
    'consumer.ReceivedAsync += async (_, message) =>',
    '{',
    '    await ApplyAsync(JsonSerializer.Deserialize<Change>(message.Body.Span, json)!);',
    '    await channel.BasicAckAsync(message.DeliveryTag, false);',
    '};',
    'string[] queues =',
    '[',
    ...quotedList(brokerDestinations(draft), '    '),
    '];',
    'foreach (var queue in queues) await channel.BasicConsumeAsync(queue, false, consumer);',
    'await Task.Delay(Timeout.Infinite);',
    '',
    csharpApply(draft),
    csharpModels(draft, [CSHARP_CHANGE]),
  );
}

function csharpWebhook(draft: ConnectionDraft): string {
  return lines(
    'using System.Security.Cryptography;',
    'using System.Text;',
    'using System.Text.Json;',
    '',
    'var secret = Environment.GetEnvironmentVariable("MDM_WEBHOOK_SECRET");',
    'if (string.IsNullOrEmpty(secret)) throw new InvalidOperationException("MDM_WEBHOOK_SECRET");',
    'var key = Convert.FromBase64String(secret.Replace("whsec_", ""));',
    CSHARP_JSON,
    '',
    'var app = WebApplication.Create(args);',
    `app.MapPost(${JSON.stringify(receiverPath(draft))}, async (HttpRequest request) =>`,
    '{',
    '    using var reader = new StreamReader(request.Body, Encoding.UTF8);',
    '    var body = await reader.ReadToEndAsync();',
    '    if (!IsAuthentic(request.Headers, body)) return Results.Unauthorized();',
    '    await ApplyAsync(JsonSerializer.Deserialize<Change>(body, json)!);',
    '    return Results.NoContent();',
    '});',
    'app.Run();',
    '',
    'bool IsAuthentic(IHeaderDictionary headers, string body)',
    '{',
    '    var timestamp = headers["webhook-timestamp"].ToString();',
    '    if (!long.TryParse(timestamp, out var seconds)) return false;',
    '    if (Math.Abs(DateTimeOffset.UtcNow.ToUnixTimeSeconds() - seconds) > 300) return false;',
    '    var content = Encoding.UTF8.GetBytes($"{headers["webhook-id"]}.{timestamp}.{body}");',
    '    var expected = Encoding.UTF8.GetBytes("v1," + Convert.ToBase64String(HMACSHA256.HashData(key, content)));',
    '    return headers["webhook-signature"].ToString().Split(\' \')',
    '        .Any(signature => CryptographicOperations.FixedTimeEquals(Encoding.UTF8.GetBytes(signature), expected));',
    '}',
    '',
    csharpApply(draft),
    csharpModels(draft, [CSHARP_CHANGE]),
  );
}

/** La ruta del receptor, tal como la escribió el tenant. */
function receiverPath(draft: ConnectionDraft): string {
  return URL.canParse(draft.url) ? new URL(draft.url).pathname : '/';
}

/* ---------- Python (3.10 o posterior) ---------- */

/** Reparte cada cambio por su tipo; los que no conoce los ignora. */
function pythonApply(draft: ConnectionDraft): string {
  return lines(
    'def apply(change):',
    ...draft.datasets.flatMap((dataset) => [`    if change["type"] == "${eventOf(dataset)}":`, `        save_${snakeOf(dataset)}(change["data"])`, `    if change["type"] == "${removalOf(dataset)}":`, `        remove_${snakeOf(dataset)}(change["data"])`]),
    '',
  );
}

function pythonSnippet(draft: ConnectionTarget): string {
  if (usesWebhook(draft)) return pythonWebhook(draft);
  const broker = brokerOf(draft);
  if (broker === 'kafka') return pythonKafka(draft);
  if (broker === 'rabbitmq') return pythonRabbit(draft);
  const start = [
    'import base64, json, os',
    draft.consumption === 'api' ? 'from urllib.parse import urlencode' : 'from urllib.parse import quote, urlencode',
    'from urllib.error import HTTPError',
    'from urllib.request import Request, urlopen',
    '',
    'credentials = f"{os.environ[\'MDM_CLIENT_ID\']}:{os.environ[\'MDM_CLIENT_SECRET\']}"',
    'token_request = Request(',
    `    "${TOKEN_URL}",`,
    '    data=urlencode({"grant_type": "client_credentials"}).encode(),',
    '    headers={"Authorization": "Basic " + base64.b64encode(credentials.encode()).decode()},',
    ')',
    'with urlopen(token_request) as response:',
    '    token = json.load(response)["access_token"]',
    '',
    'def read(url):',
    '    try:',
    '        with urlopen(Request(url, headers={"Authorization": f"Bearer {token}"})) as response:',
    '            return json.load(response)',
    '    except HTTPError as error:',
    '        if "json" not in error.headers.get_content_type():',
    '            return {"isSuccess": False, "code": f"http.{error.code}", "status": error.code}',
    '        return json.load(error)',
    '',
    'def report(result):',
    '    print(result["code"], result.get("detail"), result.get("transactionId"), result.get("brokenRules"))',
    '',
  ];
  if (draft.consumption === 'api') {
    return lines(...start, ...draft.datasets.flatMap((dataset) => [`${snakeOf(dataset)}_list = read("${datasetUrl(dataset)}")`, `if ${snakeOf(dataset)}_list["isSuccess"]:`, `    print(${snakeOf(dataset)}_list["items"])`, 'else:', `    report(${snakeOf(dataset)}_list)`]));
  }
  return lines(
    ...start,
    pythonApply(draft),
    'cursor = load_cursor()',
    'while True:',
    '    query = "" if cursor is None else f"?cursor={quote(cursor, safe=\'\')}"',
    `    page = read(f"${changesUrl()}{query}")`,
    '    if not page["isSuccess"]:',
    '        report(page)',
    '        break',
    '    for change in page["items"]:',
    '        apply(change)',
    '    cursor = page["nextCursor"]',
    '    if cursor is None:',
    '        break',
    '    save_cursor(cursor)',
  );
}

function pythonKafka(draft: ConnectionDraft): string {
  return lines(
    'import json, os',
    'from confluent_kafka import Consumer, KafkaException',
    '',
    pythonApply(draft),
    'consumer = Consumer({',
    `    "bootstrap.servers": "${draft.broker.servers}",`,
    '    "security.protocol": "sasl_ssl",',
    `    "sasl.mechanisms": "${draft.broker.mechanism}",`,
    '    "sasl.username": os.environ["KAFKA_USER"],',
    '    "sasl.password": os.environ["KAFKA_PASSWORD"],',
    `    "group.id": "${READER_GROUP}",`,
    '    "auto.offset.reset": "earliest",',
    '    "enable.auto.commit": False,',
    '})',
    'consumer.subscribe([',
    ...quotedList(brokerDestinations(draft), '    '),
    '])',
    'while True:',
    '    message = consumer.poll(1.0)',
    '    if message is None:',
    '        continue',
    '    if message.error():',
    '        raise KafkaException(message.error())',
    '    if message.value() is not None:',
    '        apply(json.loads(message.value()))',
    '    consumer.commit(message, asynchronous=False)',
  );
}

function pythonRabbit(draft: ConnectionDraft): string {
  const { host, port } = rabbitAddress(draft);
  return lines(
    'import json, os, ssl',
    'import pika',
    '',
    pythonApply(draft),
    'def on_message(channel, method, properties, body):',
    '    apply(json.loads(body))',
    '    channel.basic_ack(method.delivery_tag)',
    '',
    'connection = pika.BlockingConnection(pika.ConnectionParameters(',
    `    host="${host}",`,
    `    port=${String(port)},`,
    `    virtual_host="${draft.broker.virtualHost}",`,
    '    credentials=pika.PlainCredentials(os.environ["RABBITMQ_USER"], os.environ["RABBITMQ_PASSWORD"]),',
    `    ssl_options=pika.SSLOptions(ssl.create_default_context(), "${host}"),`,
    '))',
    'channel = connection.channel()',
    'channel.basic_qos(prefetch_count=1)',
    'queues = [',
    ...quotedList(brokerDestinations(draft), '    '),
    ']',
    'for queue in queues:',
    '    channel.basic_consume(queue, on_message)',
    'channel.start_consuming()',
  );
}

function pythonWebhook(draft: ConnectionDraft): string {
  return lines(
    'import base64, hashlib, hmac, json, os, time',
    'from http.server import BaseHTTPRequestHandler, HTTPServer',
    '',
    'secret = os.environ["MDM_WEBHOOK_SECRET"]',
    'key = base64.b64decode(secret.removeprefix("whsec_"), validate=True)',
    'if not key:',
    '    raise ValueError("MDM_WEBHOOK_SECRET")',
    '',
    'def is_authentic(headers, body):',
    '    message_id = headers.get("webhook-id", "")',
    '    timestamp = headers.get("webhook-timestamp", "")',
    '    if not timestamp.isdecimal() or abs(time.time() - int(timestamp)) > 300:',
    '        return False',
    '    content = f"{message_id}.{timestamp}.".encode() + body',
    '    expected = b"v1," + base64.b64encode(hmac.new(key, content, hashlib.sha256).digest())',
    '    signatures = headers.get("webhook-signature", "").encode().split(b" ")',
    '    return any(hmac.compare_digest(signature, expected) for signature in signatures)',
    '',
    pythonApply(draft),
    'class Receiver(BaseHTTPRequestHandler):',
    '    def do_POST(self):',
    '        body = self.rfile.read(int(self.headers.get("Content-Length", 0)))',
    '        authentic = is_authentic(self.headers, body)',
    '        if authentic:',
    '            apply(json.loads(body))',
    '        self.send_response(204 if authentic else 401)',
    '        self.end_headers()',
    '',
    'HTTPServer(("", 8080), Receiver).serve_forever()',
  );
}

/* ---------- cURL ---------- */

function curlSnippet(draft: ConnectionDraft): string {
  const urls = draft.consumption === 'api' ? draft.datasets.map(datasetUrl) : [changesUrl()];
  return lines(
    `TOKEN=$(curl -sS --fail -u "$MDM_CLIENT_ID:$MDM_CLIENT_SECRET" \\`,
    `  -d grant_type=client_credentials ${TOKEN_URL} | jq -r .access_token)`,
    '',
    ...urls.map((url) => `curl -sS -H "Authorization: Bearer $TOKEN" "${url}" \\\n  | jq 'if .isSuccess then .items else {code, detail, transactionId, brokenRules} end'`),
  );
}

export function snippet(draft: ConnectionTarget, language: Language): string {
  switch (language) {
    case 'typescript':
      return nodeSnippet(draft, true);
    case 'javascript':
      return nodeSnippet(draft, false);
    case 'csharp':
      return csharpSnippet(draft);
    case 'python':
      return pythonSnippet(draft);
    case 'curl':
      return curlSnippet(draft);
  }
}
