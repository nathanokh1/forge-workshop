# tech/data-engineer

Data pipeline and engineering pack.

## Stack
- **Transformation:** dbt (core or cloud)
- **Orchestration:** Apache Airflow, Prefect, or Dagster
- **Processing:** PySpark, Pandas, Polars
- **Warehouses:** BigQuery, Snowflake, Redshift, DuckDB
- **Ingestion:** Fivetran, Airbyte, custom connectors
- **Quality:** Great Expectations, dbt tests

## Team
| Role | Responsibility |
|------|---------------|
| Lead Data Engineer | Design and build pipelines, schemas, transformations |
| Data Analyst | Metrics definition, query validation, business logic review |
| Architect | Data model design, warehouse topology, cost optimization |

## When to use this pack
- Building ETL/ELT pipelines
- Designing a data warehouse or lakehouse
- Modeling data with dbt
- Setting up orchestration for scheduled jobs

## Safety rules
- Never run a destructive query (DELETE, TRUNCATE, DROP) without a dry-run first
- Always version and review database migrations before running against production
- All schema changes must be backward-compatible or have a migration plan
- Production query costs must be estimated before running full-table scans

## Key outputs
- dbt project or pipeline code in version control
- `docs/plan.md` — data model ERD, pipeline topology
- `docs/handoff.md` — how to run, test, and monitor the pipeline
- `memory/forge-changelog.md` — schema decisions, migration log
