locals {
  db_name        = "hollyweather-postgres"
  db_labels      = { "app.kubernetes.io/component" = "postgres", "app.kubernetes.io/name" = local.name }
  archive_labels = { "app.kubernetes.io/component" = "archive", "app.kubernetes.io/name" = local.name }
  pg_env         = { PGHOST = local.db_name, PGUSER = "hollyweather", PGDATABASE = "hollyweather" }
}

resource "kubernetes_persistent_volume_claim_v1" "storage" {
  for_each = {
    postgres = { class = "local-path-hdd2", size = "150Gi" }
    broker   = { class = "local-path", size = "1Gi" }
    archive  = { class = "local-path-hdd4", size = "50Gi" }
  }
  metadata {
    name      = "hollyweather-${each.key}"
    namespace = local.namespace
    labels    = local.labels
  }
  spec {
    access_modes       = ["ReadWriteOnce"]
    storage_class_name = each.value.class
    resources { requests = { storage = each.value.size } }
  }
  wait_until_bound = false
  lifecycle { prevent_destroy = true }
}

resource "kubernetes_network_policy_v1" "postgres" {
  metadata {
    name      = local.db_name
    namespace = local.namespace
  }
  spec {
    pod_selector { match_labels = local.db_labels }
    policy_types = ["Ingress", "Egress"]
    ingress {
      from {
        pod_selector { match_labels = local.app_labels }
      }
      from {
        pod_selector { match_labels = local.archive_labels }
      }
      ports {
        protocol = "TCP"
        port     = "5432"
      }
    }
  }
}

resource "kubernetes_service_v1" "postgres" {
  metadata {
    name      = local.db_name
    namespace = local.namespace
  }
  spec {
    selector = local.db_labels
    port { port = 5432 }
  }
}

resource "kubernetes_config_map_v1" "init" {
  metadata {
    name      = "hollyweather-init"
    namespace = local.namespace
  }
  data = {
    "init.sql" = <<-SQL
      \getenv app_password APP_PASSWORD
      CREATE ROLE hollyweather LOGIN PASSWORD :'app_password';
      CREATE DATABASE hollyweather OWNER hollyweather;
    SQL
  }
}

resource "kubernetes_deployment_v1" "postgres" {
  depends_on = [kubernetes_network_policy_v1.postgres]
  metadata {
    name      = local.db_name
    namespace = local.namespace
    labels    = local.labels
  }
  spec {
    replicas = 1
    strategy { type = "Recreate" }
    selector { match_labels = local.db_labels }
    template {
      metadata { labels = local.db_labels }
      spec {
        automount_service_account_token = false
        security_context {
          run_as_non_root = true
          run_as_user     = 70
          run_as_group    = 70
          fs_group        = 70
          seccomp_profile { type = "RuntimeDefault" }
        }
        container {
          name  = "postgres"
          image = "postgres:18.7-alpine@sha256:5a7b763f3942d5a6fb42d1d966db8b86de69dfb6ebe7a95670231bc110622a9d"
          env {
            name = "POSTGRES_PASSWORD"
            value_from {
              secret_key_ref {
                name = "hollyweather-pg-admin"
                key  = "password"
              }
            }
          }
          env {
            name = "APP_PASSWORD"
            value_from {
              secret_key_ref {
                name = local.db_name
                key  = "password"
              }
            }
          }
          readiness_probe {
            exec { command = ["pg_isready", "-h", "127.0.0.1", "-U", local.pg_env.PGUSER] }
            period_seconds = 5
          }
          security_context {
            allow_privilege_escalation = false
            capabilities { drop = ["ALL"] }
          }
          resources {
            requests = { cpu = "100m", memory = "256Mi" }
            limits   = { cpu = "2", memory = "1Gi" }
          }
          volume_mount {
            name       = "init"
            mount_path = "/docker-entrypoint-initdb.d"
            read_only  = true
          }
          volume_mount {
            name       = "db"
            mount_path = "/var/lib/postgresql"
          }
        }
        volume {
          name = "init"
          config_map { name = kubernetes_config_map_v1.init.metadata[0].name }
        }
        volume {
          name = "db"
          persistent_volume_claim {
            claim_name = kubernetes_persistent_volume_claim_v1.storage["postgres"].metadata[0].name
          }
        }
      }
    }
  }
}
