locals {
  oauth_name          = "hollyweather-google-auth"
  oauth_labels        = { "app.kubernetes.io/component" = "google-auth", "app.kubernetes.io/name" = local.name }
  allowed_google_user = "l.vandenbossche.jouvet@gmail.com"
}

resource "kubernetes_config_map_v1" "google_auth" {
  metadata {
    name      = local.oauth_name
    namespace = local.namespace
    labels    = local.labels
  }
  data = {
    "allowed-emails" = "${local.allowed_google_user}\n"
    "sign_in.html"   = file("${path.module}/portal/sign_in.html")
    "error.html"     = file("${path.module}/portal/error.html")
  }
}

resource "kubernetes_deployment_v1" "google_auth" {
  metadata {
    name      = local.oauth_name
    namespace = local.namespace
    labels    = local.labels
  }
  spec {
    replicas = 1
    selector { match_labels = local.oauth_labels }
    template {
      metadata {
        labels = local.oauth_labels
        annotations = {
          "hollyweather/portal-sha256" = sha256(jsonencode(kubernetes_config_map_v1.google_auth.data))
        }
      }
      spec {
        automount_service_account_token = false
        security_context {
          run_as_non_root = true
          run_as_user     = 65532
          run_as_group    = 65532
          seccomp_profile { type = "RuntimeDefault" }
        }
        container {
          name  = "oauth2-proxy"
          image = "quay.io/oauth2-proxy/oauth2-proxy:v7.15.6@sha256:c3415e8660af553f5e18f5d90db050614c02493c0ac6260ac59442f6d9b12048"
          args = [
            "--provider=google",
            "--scope=openid email",
            # Google fournit le jeton de renouvellement lors du consentement.
            "--prompt=consent",
            "--redirect-url=https://${var.hostname}/oauth2/callback",
            "--reverse-proxy=true",
            "--whitelist-domain=${var.hostname}",
            "--http-address=0.0.0.0:4180",
            "--code-challenge-method=S256",
            "--authenticated-emails-file=/etc/hollyweather/allowed-emails",
            "--upstream=static://202",
            "--cookie-name=__Host-hollyweather",
            "--cookie-secure=true",
            "--cookie-httponly=true",
            "--cookie-samesite=lax",
            "--cookie-expire=2160h",
            "--cookie-refresh=45m",
            "--custom-templates-dir=/etc/hollyweather",
            "--auth-logging-format={{.Timestamp}} {{.Status}}",
            "--request-logging=false",
          ]
          dynamic "env" {
            for_each = {
              OAUTH2_PROXY_CLIENT_ID     = "client-id"
              OAUTH2_PROXY_CLIENT_SECRET = "client-secret"
              OAUTH2_PROXY_COOKIE_SECRET = "cookie-secret"
            }
            content {
              name = env.key
              value_from {
                secret_key_ref {
                  name = "hollyweather-google-oauth"
                  key  = env.value
                }
              }
            }
          }
          port {
            name           = "http"
            container_port = 4180
          }
          security_context {
            allow_privilege_escalation = false
            read_only_root_filesystem  = true
            capabilities { drop = ["ALL"] }
          }
          readiness_probe {
            http_get {
              path = "/ready"
              port = "http"
            }
          }
          liveness_probe {
            http_get {
              path = "/ping"
              port = "http"
            }
            initial_delay_seconds = 10
          }
          resources {
            requests = { cpu = "20m", memory = "24Mi" }
            limits   = { cpu = "250m", memory = "96Mi" }
          }
          volume_mount {
            name       = "allowlist"
            mount_path = "/etc/hollyweather"
            read_only  = true
          }
        }
        volume {
          name = "allowlist"
          config_map { name = kubernetes_config_map_v1.google_auth.metadata[0].name }
        }
      }
    }
  }
}

resource "kubernetes_service_v1" "google_auth" {
  metadata {
    name      = local.oauth_name
    namespace = local.namespace
    labels    = local.labels
  }
  spec {
    selector = local.oauth_labels
    port {
      name        = "http"
      port        = 4180
      target_port = "http"
    }
  }
}

resource "kubernetes_ingress_v1" "google_auth" {
  metadata {
    name      = local.oauth_name
    namespace = local.namespace
    labels    = local.labels
    annotations = {
      "nginx.ingress.kubernetes.io/ssl-redirect"      = "true"
      "nginx.ingress.kubernetes.io/enable-access-log" = "false"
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
          path      = "/oauth2"
          path_type = "Prefix"
          backend {
            service {
              name = kubernetes_service_v1.google_auth.metadata[0].name
              port { name = "http" }
            }
          }
        }
      }
    }
  }
}

resource "kubernetes_network_policy_v1" "google_auth" {
  metadata {
    name      = local.oauth_name
    namespace = local.namespace
  }
  spec {
    pod_selector { match_labels = local.oauth_labels }
    policy_types = ["Ingress"]
    ingress {
      from {
        namespace_selector {
          match_labels = { "kubernetes.io/metadata.name" = "ingress-nginx" }
        }
      }
      ports {
        protocol = "TCP"
        port     = "4180"
      }
    }
  }
}

