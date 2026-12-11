# tech/devops

Infrastructure, CI/CD, containers, and cloud engineering pack.

## Stack
- **Containers:** Docker, Docker Compose
- **Orchestration:** Kubernetes (EKS, GKE, AKS)
- **IaC:** Terraform, Pulumi
- **CI/CD:** GitHub Actions, ArgoCD
- **Monitoring:** Prometheus, Grafana, Datadog
- **Cloud:** AWS, GCP, Azure (project-defined)
- **Secrets:** HashiCorp Vault, AWS Secrets Manager

## Team
| Role | Responsibility |
|------|---------------|
| Lead DevOps Engineer | Infra design, CI/CD pipelines, container configs, deployments |
| Security Reviewer | IAM policies, secret management, network security, compliance |
| Architect | System topology, cost optimization, reliability design |

## When to use this pack
- Setting up or overhauling CI/CD pipelines
- Containerizing an application
- Writing or reviewing Terraform/Pulumi infrastructure
- Configuring Kubernetes workloads
- Setting up monitoring and alerting

## Safety rules
- Never modify production infrastructure without explicit Approver approval
- Never store secrets, credentials, or API keys in code or version control
- All infra changes must have a rollback plan documented before applying
- Destructive operations (cluster deletion, volume deletion) require a second confirmation

## Key outputs
- Terraform modules or Kubernetes manifests in version control
- CI/CD pipeline definitions (`.github/workflows/`)
- `docs/plan.md` — infrastructure topology, deployment strategy
- `docs/handoff.md` — runbooks, incident response steps, monitoring links
