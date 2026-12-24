terraform {
  required_version = ">= 1.15.8"
  required_providers {
    kubernetes = {
      source  = "hashicorp/kubernetes"
      version = "~> 3.2.1"
    }
  }
}

provider "kubernetes" {
  config_path    = pathexpand(var.kubeconfig_path)
  config_context = var.kubeconfig_context
}

variable "kubeconfig_path" {
  type    = string
  default = "~/.kube/config"
}

variable "kubeconfig_context" {
  type    = string
  default = "kubernetes-admin@kubernetes"
}

variable "image" {
  type = string
  validation {
    condition     = can(regex("^.+@sha256:[a-f0-9]{64}$", var.image))
    error_message = "Utiliser le digest de l’image publiée."
  }
}

variable "hostname" {
  type    = string
  default = "hollyweather.chbrx.com"
}

variable "station_cidr" {
  type    = string
  default = "192.168.8.0/24"
}

locals {
  name          = "hollyweather"
  namespace     = kubernetes_namespace_v1.station.metadata[0].name
  broker        = "hollyweather-mqtt"
  labels        = { "app.kubernetes.io/managed-by" = "terraform", "app.kubernetes.io/name" = local.name }
  app_labels    = { "app.kubernetes.io/component" = "dashboard", "app.kubernetes.io/name" = local.name }
  broker_labels = { "app.kubernetes.io/component" = "mqtt", "app.kubernetes.io/name" = local.name }
}

resource "kubernetes_namespace_v1" "station" {
  metadata {
    name   = local.name
    labels = local.labels
  }
  lifecycle {
    prevent_destroy = true
  }
}

output "url" {
  value = "https://${var.hostname}"
}

