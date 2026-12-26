# Les installateurs mobiles peuvent demander ces fichiers sans le cookie Google.
# Seuls le manifeste et les icônes de l'application sont publics, par correspondance exacte.
resource "kubernetes_ingress_v1" "installation" {
  metadata {
    name      = "${local.name}-installation"
    namespace = local.namespace
    annotations = {
      "nginx.ingress.kubernetes.io/ssl-redirect" = "true"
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
        dynamic "path" {
          for_each = toset([
            "/manifest.webmanifest", "/icons/icon-192.png", "/icons/icon-512.png",
            "/icons/maskable-512.png", "/icons/apple-touch-icon.png", "/icons/badge-96.png",
            "/icons/alerts-96.png", "/icons/alerts-192.png", "/icons/radar-96.png", "/icons/radar-192.png"
          ])
          content {
            path      = path.value
            path_type = "Exact"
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
}
