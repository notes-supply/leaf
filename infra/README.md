# Leaf's infrastructure

What Leaf has in Sequoia's Cloudflare account, as [OpenTofu](https://opentofu.org)
configuration. What is on `main` here is what that part of production is.

| What               | Where      | Resource                           |
| ------------------ | ---------- | ---------------------------------- |
| `leaf.seqwawa.com` | Cloudflare | `cloudflare_dns_record.leaf_cname` |

The name is a CNAME to `saas.notes.supply`, not proxied: notes.supply's
Cloudflare zone serves it as a Cloudflare for SaaS custom hostname and sends it
through the tunnel to thasus. Its two TXT records, which prove the custom
hostname, were made by hand and are not managed here.

Leaf itself runs on thasus, Notes' Kubernetes cluster. Each merge to `main`
publishes `deploy/` signed, and the cluster runs it, as the top-level README
describes. The cluster's side, the namespace, the volume, the ingress and the
secrets from Infisical, is in the private repository
notes-supply/thasus-gitops, in the box `apps/leaf`, not here.

Leaf ran in Coolify on the Sequoia server until 2026-12-10. `coolify.tofu`
drops what this configuration managed there from the state without deleting
it: the stopped app and its volume are kept for a week as the way back.

## How a change reaches production

The `Infrastructure` workflow (`.github/workflows/infra.yml`) runs OpenTofu:

- **On a pull request** that touches `infra/`, it plans and writes what
  applying would change in the run's summary. Read it before merging.
- **On a merge to `main`**, it plans again and applies that plan. Applies run
  one at a time.
- **Every Monday at 05:41 UTC**, it plans `main`. When production differs, for
  example after a change made by hand in Cloudflare, the run fails and the plan
  shows the difference. Either put the change into `infra/` through a pull
  request, or undo it by running the workflow by hand on `main`, which applies
  `main` again.

The state is in the R2 bucket `sequoia-opentofu-state`, under
`sequoia-leaf/terraform.tfstate`, with a lock file beside it while a run
writes.

## The two R2 buckets

`sequoia-opentofu-state` and `sequoia-leaf-backups` are in the Notes Supply AB
Cloudflare account, not the Sequoia one. They were made by hand and are not
managed here: creating or configuring buckets takes a token that can also
delete every other bucket in that account. Instead, each bucket has its own R2
token that can read and write objects in that bucket and nothing else. A leaked
token puts at most that one bucket's contents at risk.

Leaf copies each new database snapshot to `sequoia-leaf-backups`, which has a
rule, set by hand, that deletes objects 30 days after they are written. Its
`BACKUP_S3_*` settings and key are in Infisical project `leaf`. The state
bucket has no such rule.

The account's ID is only in the `R2_ENDPOINT` secret and in Infisical, never in
this repository or in a plan.

## Credentials

The workflow uses five repository secrets:

| Secret                 | What it is                                                                     |
| ---------------------- | ------------------------------------------------------------------------------ |
| `CLOUDFLARE_API_TOKEN` | Sequoia account token `sequoia-leaf-opentofu-ci`: DNS of seqwawa.com only.     |
| `R2_ENDPOINT`          | `https://<account id>.r2.cloudflarestorage.com` of the buckets' account.       |
| `R2_ACCESS_KEY_ID`     | The access key of the R2 token for `sequoia-opentofu-state` and nothing else.  |
| `R2_SECRET_ACCESS_KEY` | That R2 token's secret key.                                                    |
| `COOLIFY_TOKEN`        | Coolify API token `sequoia-leaf-opentofu-ci`. Only for dropping the old state. |

None of them expire. To replace a token, make a new one, update the secrets,
run the workflow by hand, then delete the old one. Once `coolify.tofu` has been
applied, the Coolify token, the Coolify provider and `coolify.tofu` itself can
go.

## What is not managed here

- **The cluster's side of Leaf**, in notes-supply/thasus-gitops.
- **The custom hostname in notes.supply** and its two TXT records in seqwawa.com.
- **The two R2 buckets**, as described above.
- **The moderator Worker** in `moderator/`, which judges Leaf's chat lines. It
  is deployed by hand; its README says how and what its secret can do.

## Running it by hand

Only to look. Changes go through pull requests.

```sh
export CLOUDFLARE_API_TOKEN=... COOLIFY_TOKEN=... AWS_ACCESS_KEY_ID=... AWS_SECRET_ACCESS_KEY=...
export AWS_ENDPOINT_URL_S3=https://<account id>.r2.cloudflarestorage.com
export COOLIFY_ENDPOINT=https://coolify.seqwawa.com
tofu -chdir=infra init
tofu -chdir=infra plan
```
