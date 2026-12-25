resource "kubernetes_config_map_v1" "broker" {
  metadata {
    name      = local.broker
    namespace = local.namespace
    labels    = local.labels
  }
  data = {
    "mosquitto.conf" = <<-CONF
      listener 8883
      allow_anonymous false
      certfile /mqtt/tls.crt
      keyfile /mqtt/tls.key
      password_file /mqtt/passwords
      acl_file /config/acl
      persistence true
      persistence_location /data/
      autosave_interval 30
      queue_qos0_messages true
      max_queued_messages 20000
      log_dest stdout
      log_type error
      log_type warning
    CONF
    "acl"            = <<-ACL
      user hollyweather-station
      topic write hollyweather/v1/status
      topic write hollyweather/v1/measure/+

      user hollyweather-reader
      topic read hollyweather/v1/status
      topic read hollyweather/v1/measure/+
    ACL
  }
}

resource "kubernetes_deployment_v1" "broker" {
  metadata {
    name      = local.broker
    namespace = local.namespace
    labels    = local.labels
  }
  spec {
    replicas = 1
    strategy { type = "Recreate" }
    selector { match_labels = local.broker_labels }
    template {
      metadata {
        labels = local.broker_labels
        annotations = {
          "hollyweather/config-sha256" = sha256(jsonencode(kubernetes_config_map_v1.broker.data))
        }
      }
      spec {
        automount_service_account_token = false
        security_context {
          run_as_non_root = true
          run_as_user     = 1883
          run_as_group    = 1883
          fs_group        = 1883
          seccomp_profile { type = "RuntimeDefault" }
        }
        container {
          name    = "mosquitto"
          image   = "eclipse-mosquitto:2.0.22@sha256:81a6193ae693942a3231cd3ac52875b02b7e3a19da671b2fb4b55cc874c5b279"
          command = ["mosquitto", "-c", "/config/mosquitto.conf"]
          port {
            name           = "mqtts"
            container_port = 8883
          }
          security_context {
            allow_privilege_escalation = false
            read_only_root_filesystem  = true
            capabilities { drop = ["ALL"] }
          }
          readiness_probe {
            tcp_socket { port = "mqtts" }
          }
          liveness_probe {
            tcp_socket { port = "mqtts" }
            initial_delay_seconds = 10
          }
          resources {
            requests = { cpu = "20m", memory = "24Mi" }
            limits   = { cpu = "300m", memory = "64Mi" }
          }
          volume_mount {
            name       = "data"
            mount_path = "/data"
          }
          volume_mount {
            name       = "config"
            mount_path = "/config"
            read_only  = true
          }
          volume_mount {
            name       = "credentials"
            mount_path = "/mqtt"
            read_only  = true
          }
        }
        volume {
          name = "data"
          persistent_volume_claim {
            claim_name = kubernetes_persistent_volume_claim_v1.storage["broker"].metadata[0].name
          }
        }
        volume {
          name = "config"
          config_map { name = kubernetes_config_map_v1.broker.metadata[0].name }
        }
        volume {
          name = "credentials"
          secret {
            secret_name  = "hollyweather-mqtt"
            default_mode = "0440"
          }
        }
      }
    }
  }
}

resource "kubernetes_service_v1" "broker" {
  metadata {
    name      = local.broker
    namespace = local.namespace
    labels    = local.labels
  }
  spec {
    type                    = "NodePort"
    selector                = local.broker_labels
    external_traffic_policy = "Local"
    port {
      name        = "mqtts"
      port        = 8883
      target_port = "mqtts"
      node_port   = 31883
    }
  }
}

variable "station_iot_ip" {
  type        = string
  description = "Adresse IPv4 de la station sur le réseau IoT"
  default     = null
  validation {
    condition     = var.station_iot_ip == null || can(cidrnetmask("${var.station_iot_ip}/32"))
    error_message = "Indiquer une adresse IPv4 seule."
  }
}

resource "kubernetes_network_policy_v1" "broker" {
  metadata {
    name      = local.broker
    namespace = local.namespace
  }
  spec {
    pod_selector { match_labels = local.broker_labels }
    policy_types = ["Ingress"]
    ingress {
      from {
        ip_block { cidr = var.station_cidr }
      }
      dynamic "from" {
        for_each = var.station_iot_ip[*]
        content {
          ip_block { cidr = "${from.value}/32" }
        }
      }
      from {
        pod_selector { match_labels = local.app_labels }
      }
      ports {
        protocol = "TCP"
        port     = "8883"
      }
    }
  }
}

