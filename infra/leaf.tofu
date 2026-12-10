# leaf.seqwawa.com, the name players reach Leaf by. Leaf runs on thasus, and
# the name points at notes.supply's Cloudflare for SaaS fallback origin, which
# serves it as a custom hostname. It was made by hand at the move on
# 2026-12-10 and adopted here as it is.
resource "cloudflare_dns_record" "leaf_cname" {
  zone_id = local.zone_id
  name    = "leaf.seqwawa.com"
  type    = "CNAME"
  content = "saas.notes.supply"
  # Not proxied in this zone: notes.supply's zone is the one that serves it.
  proxied = false
  ttl     = 60
  comment = "Leaf on thasus: Cloudflare for SaaS custom hostname of notes.supply"
}

import {
  to = cloudflare_dns_record.leaf_cname
  id = "${local.zone_id}/e39efbe7191f2b541c909c5793afb649"
}
