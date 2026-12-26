mock_provider "kubernetes" {}

run "smtp" {
  command = plan
  variables {
    image         = "test.invalid/app@sha256:1111111111111111111111111111111111111111111111111111111111111111"
    archive_image = "test.invalid/app@sha256:1111111111111111111111111111111111111111111111111111111111111111"
  }
  assert {
    condition = kubernetes_deployment_v1.dashboard.spec[0].template[0].metadata[0].labels["smtp.chbrx.com/client"] == "hollyweather" && toset([
      for e in kubernetes_deployment_v1.dashboard.spec[0].template[0].spec[0].container[0].env : e.name
      if try(e.value_from[0].config_map_key_ref[0].name == "chbrx-smtp-hollyweather" && e.value_from[0].config_map_key_ref[0].optional && e.value_from[0].config_map_key_ref[0].key == e.name, false)
    ]) == toset(["SMTP_CA_PEM", "SMTP_URL", "SMTP_PORT", "SMTP_SENDER", "SMTP_STARTTLS"])
    error_message = "Vérifier la configuration SMTP facultative du tableau de bord."
  }
  assert {
    condition = anytrue([for rule in kubernetes_network_policy_v1.dashboard.spec[0].egress :
      try(one(rule.to).namespace_selector[0].match_labels["kubernetes.io/metadata.name"] == "chbrx-smtp" &&
        one(rule.to).pod_selector[0].match_labels["app.kubernetes.io/name"] == "postfix" &&
      one(rule.ports).port == "2528", false)
    ])
    error_message = "SMTP egress must target Postfix on TCP 2528."
  }
}
