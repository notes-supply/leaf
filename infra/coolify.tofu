# Leaf ran in Coolify on the Sequoia server until 2026-12-10. These blocks drop
# what was there from the state and leave the things themselves alone: the
# stopped app and its volume are the way back for a week, and the A record was
# deleted by hand at the move. Applying them deletes nothing.

removed {
  from = cloudflare_dns_record.leaf
  lifecycle {
    destroy = false
  }
}

removed {
  from = coolify_project.leaf
  lifecycle {
    destroy = false
  }
}

removed {
  from = coolify_application_github_app.leaf
  lifecycle {
    destroy = false
  }
}

removed {
  from = coolify_storage.data
  lifecycle {
    destroy = false
  }
}

removed {
  from = coolify_environment_variable.backend_url
  lifecycle {
    destroy = false
  }
}

removed {
  from = coolify_environment_variable.sierra_url
  lifecycle {
    destroy = false
  }
}

removed {
  from = coolify_environment_variable.world_open
  lifecycle {
    destroy = false
  }
}

removed {
  from = coolify_environment_variable.backup_endpoint
  lifecycle {
    destroy = false
  }
}

removed {
  from = coolify_environment_variable.backup_bucket
  lifecycle {
    destroy = false
  }
}
