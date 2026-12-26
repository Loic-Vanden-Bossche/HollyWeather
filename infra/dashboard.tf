resource "kubernetes_persistent_volume_claim_v1" "history" {
  metadata {
    name      = "hollyweather-history"
    namespace = local.namespace
    labels    = local.labels
  }
  spec {
    access_modes       = ["ReadWriteOnce"]
    storage_class_name = "local-path"
    resources {
      requests = { storage = "1Gi" }
    }
  }
  wait_until_bound = false
  lifecycle {
    prevent_destroy = true
  }
}

resource "kubernetes_deployment_v1" "dashboard" {
  metadata {
    name      = local.name
    namespace = local.namespace
    labels    = local.labels
  }
  spec {
    replicas = 1
    strategy { type = "Recreate" }
    selector { match_labels = local.app_labels }
    template {
      metadata { labels = merge(local.app_labels, { "smtp.chbrx.com/client" = "hollyweather" }) }
      spec {
        automount_service_account_token = false
        security_context {
          run_as_non_root = true
          run_as_user     = 1000
          run_as_group    = 1000
          fs_group        = 1000
          seccomp_profile { type = "RuntimeDefault" }
        }
        container {
          name  = "dashboard"
          image = var.image
          port {
            name           = "http"
            container_port = 3000
          }
          dynamic "env" {
            for_each = toset(["SMTP_URL", "SMTP_PORT", "SMTP_SENDER", "SMTP_STARTTLS", "SMTP_CA_PEM"])
            content {
              name = env.value
              value_from {
                config_map_key_ref {
                  name     = "chbrx-smtp-hollyweather"
                  key      = env.value
                  optional = true
                }
              }
            }
          }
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
          env {
            name  = "MQTT_URL"
            value = "mqtts://${local.broker}.${local.namespace}.svc.cluster.local:8883"
          }
          env {
            name  = "MQTT_USERNAME"
            value = "hollyweather-reader"
          }
          env {
            name = "MQTT_PASSWORD"
            value_from {
              secret_key_ref {
                name = "hollyweather-reader"
                key  = "password"
              }
            }
          }
          env {
            name  = "MQTT_CA_FILE"
            value = "/mqtt/ca.crt"
          }
          security_context {
            allow_privilege_escalation = false
            read_only_root_filesystem  = true
            capabilities { drop = ["ALL"] }
          }
          readiness_probe {
            http_get {
              path = "/api/status"
              port = "http"
            }
          }
          liveness_probe {
            tcp_socket { port = "http" }
            initial_delay_seconds = 10
          }
          resources {
            requests = { cpu = "50m", memory = "96Mi" }
            limits   = { cpu = "1", memory = "256Mi" }
          }
          volume_mount {
            name       = "history"
            mount_path = "/data"
          }
          volume_mount {
            name       = "ca"
            mount_path = "/mqtt"
            read_only  = true
          }
        }
        volume {
          name = "history"
          persistent_volume_claim {
            claim_name = kubernetes_persistent_volume_claim_v1.history.metadata[0].name
          }
        }
        volume {
          name = "ca"
          secret {
            secret_name = "hollyweather-mqtt-ca"
          }
        }
      }
    }
  }
}

resource "kubernetes_service_v1" "dashboard" {
  metadata {
    name      = local.name
    namespace = local.namespace
    labels    = local.labels
  }
  spec {
    selector = local.app_labels
    port {
      name        = "http"
      port        = 3000
      target_port = "http"
    }
  }
}

resource "kubernetes_ingress_v1" "dashboard" {
  metadata {
    name      = local.name
    namespace = local.namespace
    labels    = local.labels
    annotations = {
      "cert-manager.io/cluster-issuer"                     = "letsencrypt-production"
      "nginx.ingress.kubernetes.io/proxy-buffering"        = "off"
      "nginx.ingress.kubernetes.io/proxy-read-timeout"     = "3600"
      "nginx.ingress.kubernetes.io/ssl-redirect"           = "true"
      "nginx.ingress.kubernetes.io/auth-always-set-cookie" = "true"
      "nginx.ingress.kubernetes.io/auth-url"               = "http://${kubernetes_service_v1.google_auth.metadata[0].name}.${local.namespace}.svc.cluster.local:4180/oauth2/auth"
      "nginx.ingress.kubernetes.io/auth-signin"            = "https://${var.hostname}/oauth2/sign_in?rd=$escaped_request_uri"
    }
  }
  spec {
    ingress_class_name = "nginx"
    tls {
      hosts       = [var.hostname]
      secret_name = "hollyweather-tls"
    }
    rule {
      host = var.hostname
      http {
        path {
          path      = "/"
          path_type = "Prefix"
          backend {
            service {
              name = kubernetes_service_v1.dashboard.metadata[0].name
              port { name = "http" }
            }
          }
        }
      }
    }
  }
}

