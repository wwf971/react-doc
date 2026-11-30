<!-- The design of the shared config of the remote backend on AWS: where its sections are kept, how they are written and read, what a service does when it has none. Parent document: @react-doc/backend_remote/README.md. What a section means: @react-doc/backend_remote/config/doc/README.md. Its code and scripts: @aws_oa/_doc_page_config (doc_page_config_impl.md there says how to run them), and the two modules every service reads it through, @aws_oa/aws_utils/shared_config_util.py and access_rule_util.py. -->

# The Shared Config on AWS

The [shared config](../config/doc/README.md) of a deployment on AWS is one DynamoDB table and nothing else: no function, no api, no fee while nobody reads. Its truth is the layered config of a sub-project of its own (`@aws_oa/_doc_page_config`), which a script writes into the table; each service reads the row of the section it needs while it runs.

<!--renderComp=DiagramText-->
```text
 _doc_page_config/config.yaml        the truth: the sections, as yaml
 + config.0.yaml (authentic)             │
                                         │ ensure_architect.py
                                         │   every section checked, then
                                         ▼   written when it differs
                              ┌────────────────────────┐
                              │ DynamoDB  --config     │
                              │ section#{name}         │
                              │   current   rev#000001 │
                              └───────────┬────────────┘
        one consistent read, kept 60 s    │   (dynamodb:GetItem, nothing else)
        per execution environment         │
   ┌──────────────────┬───────────────────┼───────────────────┐
   ▼                  ▼                   ▼                   ▼
 account service    code service      vault service      deployment service
 section signUp     access            access             access
 (its pool trigger) .serviceByName    .serviceByName     .serviceByName
                    .code             .vault             .deploy
```

## The resources

| resource | name | what it is for |
| --- | --- | --- |
| DynamoDB table | `{prefix}--config` | the sections, each with its revisions; on-demand billing |

Nothing else is made. Every reader is a function of another sub-project, whose role is given `dynamodb:GetItem` on this one table by its own ensure script.

## The table

`pk` + `sk`, both texts, no index.

| pk | sk | the row |
| --- | --- | --- |
| `section#{name}` | `current` | the section as it holds now: `value` (json text), `revision`, `timeUpdated` (unix ms), `writer` |
| `section#{name}` | `rev#{revision}` (8 digits) | every revision the section had, the same fields |

- **A section is kept as json text**, so what a service reads is exactly what was written: a table would turn its numbers into decimals, and two readers would make two things of them. "Did it change" is a comparison of two texts.
- **A write is one transaction**: the row `current` replaced on the condition that its revision is still the one read, and the row of the new revision added. Two writers at once: one wins, the other is told.
- **The same value written again writes nothing**: running the script twice makes no revision.
- **A section the files no longer have loses its row `current`** (a service then reads nothing, and holds its own default); its revisions stay, and a section written again goes on counting.

## Writing

One script, `ensure_architect.py` of `_doc_page_config`:

<!--renderComp=DiagramText-->
```text
ensure_architect.py
  -> the layered config read (config.yaml, config.0.yaml: a list of the
     authentic layer replaces the list of the example layer whole)
  -> every section checked by what reads it at a service
       signUp   signup_policy_util.signup_policy_read
       access   access_rule_util.access_section_read
     a section that does not read, or a name that is none: the script ends,
     nothing is written, the services go on with what the table holds
  -> the table ensured
  -> each section written when it differs (a new revision)
  -> a section the table holds and the config no longer names: removed
ensure_architect.py --show               what the table holds now
ensure_architect.py --history signUp     the revisions of one section
```

**Only the script writes.** The role of a function has no write permission on the table, and the account console has no route for it: the files are the one truth. An edit in the AWS console would hold until the next run of the script, which writes the files' value over it.

## Reading

Every reader goes through one standalone module, zipped into its function (`shared_config_util.py`):

<!--renderComp=DiagramText-->
```text
SharedConfig.section_get(name)
  -> the function has no TABLE_CONFIG in its environment    None
     (a deployment without a shared config)
  -> read within the last 60 s by this execution environment    that value
  -> GetItem section#{name} / current, consistent
       no such row                                          None
       a row                                                its value
  -> the table cannot be read                               the error is raised

None: the service holds the default of its own config.
```

- **A missing table is not a failure, an unreadable one is.** A service deployed without a shared config works by its own config. One that names a table it cannot read answers `-1` with http 500 for a request that needs the rules: it never falls back to "everybody".
- **A value that does not read is a failure too**: the rules of a service are checked again when they are applied (`access_read`), so a row written past the script is not obeyed blindly.
- **The cost is one read a minute per warm execution environment**, whatever the traffic.
- **A service is told of the table by its own ensure script**, which reads `config_gen.yaml` of `_doc_page_config` when it runs: the environment variable, and the statement of its role. A service ensured before the table existed is ensured once more.

| who reads | which section | where |
| --- | --- | --- |
| the account service (`_0_auth_cognito`) | `signUp`, when its config says `policy_source: shared` | its pool trigger, before an account is made; `GET /status` |
| the code, vault and deployment services | `access.serviceByName.{code\|vault\|deploy}` | the frame every service stands on (`RemoteService.access_get`), at every request |

## Order of a deployment

```text
_doc_page_config     the table, the sections
_0_auth_cognito      the pool, the account service (reads signUp)
_doc_page_code, _doc_page_vault, _doc_page_deploy     (read access)
_doc_page_center     the page
```

Changing a section afterwards is the first line alone.

## Where the code is

```text
@aws_oa/_doc_page_config/
  config.yaml, config.0.yaml     the sections (example layer, authentic layer)
  ensure_architect.py            the table, the sections written; --show, --history, --delete all
  config_gen.py                  the name of the table; what checks each section
  test.py                        the rules, the store in memory, a temporary table on aws
@aws_oa/aws_utils/
  shared_config_util.py          the rows, SharedConfig (reading), section_write (writing)
  access_rule_util.py            the rules of the section access: read, decide; pure
  signup_policy_util.py          the policy of the section signUp: read, decide; pure
```
