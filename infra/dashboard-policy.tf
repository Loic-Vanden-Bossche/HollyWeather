resource "kubernetes_network_policy_v1" "dashboard" {
  metadata {
    name      = local.name
    namespace = local.namespace
  }
  spec {
    pod_selector { match_labels = local.app_labels }
    policy_types = ["Ingress", "Egress"]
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

