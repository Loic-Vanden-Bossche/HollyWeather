resource "kubernetes_network_policy_v1" "dashboard" {
  metadata {
    name      = local.name
    namespace = local.namespace
  }
  spec {
    pod_selector { match_labels = local.app_labels }
    policy_types = ["Ingress", "Egress"]
    egress {
      to {
        namespace_selector { match_labels = { "kubernetes.io/metadata.name" = "chbrx-smtp" } }
        pod_selector { match_labels = { "app.kubernetes.io/name" = "postfix" } }
      }
      ports {
        protocol = "TCP"
        port     = "2528"
      }
    }
    # Prévisions, vigilances et relais Web Push à adresses variables.
    # Les destinations des abonnements sont aussi filtrées dans l'API.
    egress {
      to {
        ip_block {
          cidr = "0.0.0.0/0"
          except = [
            "0.0.0.0/8", "10.0.0.0/8", "100.64.0.0/10", "127.0.0.0/8",
            "169.254.0.0/16", "172.16.0.0/12", "192.0.0.0/24", "192.168.0.0/16",
            "198.18.0.0/15", "224.0.0.0/4", "240.0.0.0/4"
          ]
        }
      }
      ports {
        protocol = "TCP"
        port     = "443"
      }
    }
    ingress {
      from {
        namespace_selector {
          match_labels = { "kubernetes.io/metadata.name" = "ingress-nginx" }
        }
      }
      ports {
        protocol = "TCP"
        port     = "3000"
      }
    }
    egress {
      to {
        pod_selector { match_labels = local.db_labels }
      }
      ports {
        protocol = "TCP"
        port     = "5432"
      }
    }
    egress {
      to {
        pod_selector { match_labels = local.broker_labels }
      }
      ports {
        protocol = "TCP"
        port     = "8883"
      }
    }
    egress {
      to {
        namespace_selector {
          match_labels = { "kubernetes.io/metadata.name" = "kube-system" }
        }
      }
      ports {
        protocol = "UDP"
        port     = "53"
      }
      ports {
        protocol = "TCP"
        port     = "53"
      }
    }
  }
}

