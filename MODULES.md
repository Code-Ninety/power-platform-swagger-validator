# Modules, in building order

Each one: read its part of SPEC.md, its notes here and its test file, write the code, run its test, commit. Types and signatures in `src/core/` are fixed; a body that throws `Not written yet.` is yours. Sizes are lines of code, a guide and not a limit. Small helpers go into files of their own beside the module.

| # | Files | Interface | Test | Size |
|---|---|---|---|---|
| 1 | `json.ts` | `parseJson(text)`, `pointerOf(node)`, `lineCounter(text)` | `npx vitest run test/json.test.ts` | 200 |
| 2 | `connector.ts` | `readConnector(root)` with `operations`, `byId`, `follow`, `schemaAt`, `schemasFrom` | `npx vitest run test/connector.test.ts` | 200 |
| 3 | `check.ts`, `fields.ts` | `check(text, options)`, `checkFields` | `npx vitest run test/rules.test.ts -t fields`, `test/check.test.ts` | 400 |
| 4 | `schemas.ts` | `checkSchemas` | `npx vitest run test/rules.test.ts -t schemas` | 300 |
| 5 | `operations.ts`, `webhooks.ts` | `checkOperations`, `checkWebhooks` | `-t operations`, then `-t webhooks` | 400 |
| 6 | `dynamic.ts` | `checkDynamic` | `npx vitest run test/rules.test.ts`, `properties`, `hostile` | 350 |
| 7 | `command.ts`, `mcp/tools.ts`, `page/` | `run(args, around)`, the tool `check_connector`, the page | `command`, `mcp`, then `npm run check` and `npm run published` | 300 |

Module 3 puts `checkFields` into `GROUPS` in `check.ts`; each later module adds its own. Which rule belongs to which module stands in `test/cases/groups.ts`; a few tests in `check.test.ts` and most in `properties` and `hostile` need all of them.

`npm run published` fetches Microsoft's connectors (15 seconds, 110 MB in `published/`, ignored by git) and compares every file. The expected counts come from a second checker that was written apart from this one. Where the two differ, read the rule and the file: if the expectation is wrong, correct it in `published.json` and write the reason into STATE.md.

## Readings

"Input" is every schema reached from a body parameter, "answer" every schema reached from a response. `x-` keys are skipped everywhere.

**3. Fields.**
- `ExtensionNameNotValid`: a key OpenAPI 2.0 does not know, in the file, `info`, `contact`, `license`, `externalDocs`, tags, path items, operations, parameters, `items`, headers, answers and schemas. In a body parameter a key that other parameters may have is `BodyParameterPropertyNotValid`. Schemas also allow `$ref`, `title`, `maxProperties`, `minProperties`, `required`, `allOf`, `properties`, `additionalProperties`, `discriminator`, `readOnly`, `xml`, `externalDocs` and `example`, but not JSON Schema's others.
- `JsonTypeIncorrect`: the type of each of these keys by OpenAPI 2.0, and anything but an object where a path item, parameter, answer, header, schema, tag, security definition or requirement has to stand. `items` is one schema, not a list. An integer is a number, `5.0` is an integer. Not judged: `type`, `default`, `example`, `$ref` (its rules are in module 4), `swagger`.
- `RequiredPropertyMissing`: `info`, `paths`; `title`, `version` of `info`; `name` of license and tag; `url` of externalDocs; `name`, `in` of a parameter, `name` of a body; `type` of a parameter that has no `schema`; `type` of a header; `description` of an answer; `type` of a security definition. An empty string there is `RequiredValueEmpty`. A missing `swagger` is `SpecificationVersionIncorrect` at the top.
- `JsonValueNotInEnum`: `in`, `type`, `collectionFormat`, `flow`, `in` of an API key, `type` of a security definition, `x-ms-visibility`, `x-ms-trigger`, `x-ms-url-encoding`, and `status` in `x-ms-api-annotation` (`Production`, `Preview`). Capitals count. For `type` the list is the same everywhere: the JSON Schema types, `null` included, and `file`.
- `ArrayDuplicateValue`: `enum`, `required`, `schemes`, `consumes`, `produces`, `security` and the tags of an operation; at every repetition. Values are equal when their JSON is, whatever the order of keys.
- `MimeTypeNotValid`: not `type/subtype`, with or without parameters. The four types the page lists cannot be meant as the only ones: published connectors use 62. `ConnectionIdParameterNotAllowed`: exactly `connectionId`.
- `HostNameNotValid`: letters, digits, `-._~`, percent-encoding or an address in brackets, and a port. `UrlNotValid`: only keys called `url`; scheme, `://`, a host, no blanks. `ContactEmailNotValid`: ASCII, one `@`, a domain with a dot.
- `PatternShouldBeValidRegularExpression`: what `new RegExp` refuses. Microsoft runs .NET, so a pattern with `(?` before anything but `:`, `=`, `!`, `<=` or `<!` (group names follow other rules there), or with `\z`, `\Z`, `\A`, `\G` or `\p`, is not judged.
- `DefaultValueMustMatchType` and `InvalidEnumValue` need a `type` that OpenAPI knows. `SecuritySchemePropertyRequired`: `name`, `in` for `apiKey`; `flow` and its addresses for `oauth2`; not `scopes`, which Microsoft's schema does not ask for. `SchemeNotSupported` is `ws` and `wss`, `SchemeNotValid` everything else but `http` and `https`.
- Contents of `example`, `examples`, `default` and `enum` are data and never judged.

**4. Schemas.**
- Every schema is judged once, where it is written, also one that nothing uses.
- `...ReferenceNotValid`: does not start with `#/definitions/` (or `parameters`, `responses`), or holds a `~` without 0 or 1. A name in a reference may be written as it is or with `%20` and the like. `AdditionalPropertyNotAllowedAdjacentToRef`: every other key beside a `$ref`, `x-` keys included.
- `ParameterRefLoopNotAllowed`, `ResponseRefLoopNotAllowed`: an entry of `parameters` or `responses` that is itself a `$ref`. For definitions the page's two sentences differ, so only bare references that lead back to themselves are `SchemaRefLoopNotAllowed`.
- `RequiredLoopInSchemaNotAllowed`: a definition that reaches itself through required properties and `allOf` only, at each definition of the circle. Lists end a circle.
- The parts of an `allOf` describe one value: `RequiredPropertyDefinitionMissing` is not judged when the schema has `allOf` or is written in one. `RequiredPropertyNotOnObject`: only when a `type` is there. The same for `DiscriminatorMustBeARequiredStringProperty` and `allOf`.
- `InvalidStringBinaryProperty`: in input, below the top. `SchemaTypeFileNotValid`: anywhere but at the top of an answer. `RequiredReadOnlyPropertyNotAllowedAsInput`: in input, at the property.
- `InternalPropertyWithDefaultOptional`: parameters and properties; for a property the whole `allOf` it is written in may require it. `QueryParameterEncodingNotSupported`: anything but `single`.
- `InvalidCustomEditorExtensionDictionaryValue`: `type` is there and not `object`, or `additionalProperties` is `false`.

**5. Operations and webhooks.**
- Path templates: `OperationPathTemplateNotValid` ends the questions about its variables; so does a `=` in one. `DuplicateOperationPath` and `PartialDuplicateOperationPath`: same method, same number of segments, reported once at the later operation. Partial: every pair of segments is equal or one of the two is only a variable. When one path is a duplicate of one and similar to another, both are reported.
- `OperationMustHaveResponse`, then nothing more about answers. `OperationShouldHaveSuccessfulResponse`: no 2xx. `SchemaDefinitionSetIncorrectly`: neither 200 nor 201 has a schema and the path has no `x-ms-notification-content` with one. `OperationHasManyResponsesWithSchema` counts `default` as well.
- `ResponseExampleMustBeProducedByOperation`: only where `produces` is there, its own or the file's.
- `OperationParametersContain...` judges what the operation lists, `PathParametersContain...` what the path lists. Two bodies are the second kind of fault, not also a duplicate. `BodyOrFormData...` and `ParameterListContains...` judge both lists together; the first is reported at the parameter.
- `OperationMissingPathParameter`: once for each operation. `PathParameterNotDefinedInTemplate` of a path is judged only when it has an operation.
- `OperationSummaryTooLong`: 120 characters or more. `StringBinaryNotSupportedForFormUrlEncoded`: form data, when `application/x-www-form-urlencoded` is one of the types in `consumes`, its own or the file's.
- Families: in the order of the file. The third active operation, the second with `Production`, the second without a revision. `OperationRevisionEmpty`: a family without a revision.
- Webhook: an operation with `x-ms-notification-url: true` in its input, or with `x-ms-trigger` in a path with `x-ms-notification-content`. The content may stand at the path or at the operation.
- `NotificationUrlNotRequired`: every step inside the schema is in `required`, of the schema itself or of any part of the same `allOf`. The `required` of the body parameter itself does not count: 36 published connectors leave it out. `NotificationUrlNotInternal`: the property, a schema above it or the parameter is `internal`. Visit a schema once for each value it is a part of and each pair (required so far, internal so far).
- `NotificationUrlNotAllowedInThisPosition`: parameters that are no body, and answers; not when the same schema is also input.

**6. Dynamic.** `DynamicExtensionDefinitionNotAllowedInParameter`: any of the five in a body parameter itself, and nothing more about it.
The five extensions `x-ms-dynamic-values`, `-list`, `-schema`, `-properties`, `-tree` (its `open` and `browse`), found on every parameter and every schema of input and answers, judged for each operation that uses them, reported once. Those in `x-ms-notification-content` are not judged: no operation calls them.
- The source is the operation that uses the extension, the target the one it calls. A name in a call: a parameter; `parameter/path/in/body`; in the old extensions also a property of the body. A dot in a source name may be meant as a slash: not judged when not found. A body that is not described hides everything: not judged.
- `OperationIdNotFound`: also `testConnection`, `file-picker`, `x-ms-notification` and `simulate`. Not `replacement`, which may name another connector.
- `...AmbiguousReferences`: `{ "parameter": "x" }` in an old extension, without its new twin beside it, where `x` is a parameter and a property at the top of the body. `...NonParameterReferences`: `x` is no parameter but such a property, or holds a slash.
- `DynamicPropertiesItemValuePathMismatch`: expected is `value-path` without a last `properties`; nothing left means the key is absent or empty.
- `OperationMissingRequiredProperty`: a required parameter of the target without a default that no name in the call reaches. `OperationParameterRequiredMismatch`: required there, optional and without a default here. Types: an integer fits a number.
- In the old extensions a value that is not `{ "parameter": ... }` is static; in the new ones `{ "value": ... }`.
- `InvokedOperationShouldProduce...`: the lowest 2xx answer with a schema. An absent collection means that the answer itself is the list. `unknown` from `schemaAt` is never a fault.

**7. Ways in.** `server.ts` and `lines.ts` stay as they are. The page shows text with `textContent` only and gets a look of its own. Set `size-budget.json` a little above the real sizes. At the end `npm run mutation` in parts, at most two minutes each (`npx stryker run --mutate src/core/<file>.ts`).
