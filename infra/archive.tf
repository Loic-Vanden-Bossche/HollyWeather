variable "archive_image" {
  type = string
  validation {
    condition     = can(regex("^.+@sha256:[a-f0-9]{64}$", var.archive_image))
    error_message = "Utiliser le digest de l’image publiée."
  }
}

resource "kubernetes_cron_job_v1" "archive" {
  metadata {
    name      = "hollyweather-archive"
    namespace = local.namespace
    labels    = local.labels
  }
  spec {
    schedule                      = "17 * * * *"
    concurrency_policy            = "Forbid"
    successful_jobs_history_limit = 2
    failed_jobs_history_limit     = 2
    job_template {
      metadata { labels = local.archive_labels }
      spec {
        backoff_limit = 3
        template {
          metadata { labels = local.archive_labels }
          spec {
            restart_policy                  = "Never"
            automount_service_account_token = false
            security_context {
              run_as_non_root = true
              run_as_user     = 1000
              run_as_group    = 1000
              fs_group        = 1000
              seccomp_profile { type = "RuntimeDefault" }
            }
            container {
              name  = "archive"
              image = var.archive_image
              dynamic "env" {
                for_each = local.pg_env
                content {
                  name  = env.key
                  value = env.value
                }
              }
              env {
                name = "PGPASSWORD"
                value_from {
                  secret_key_ref {
                    name = local.db_name
                    key  = "password"
                  }
                }
              }
              security_context {
                allow_privilege_escalation = false
                capabilities { drop = ["ALL"] }
              }
              resources {
                requests = { cpu = "50m", memory = "96Mi" }
                limits   = { cpu = "1", memory = "512Mi" }
              }
              volume_mount {
                name       = "archive"
                mount_path = "/archive"
              }
            }
            volume {
              name = "archive"
              persistent_volume_claim {
                claim_name = kubernetes_persistent_volume_claim_v1.storage["archive"].metadata[0].name
              }
            }
          }
        }
      }
    }
  }
}
