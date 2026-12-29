# Cloud Frame compared with AWS, Microsoft Azure and Google Cloud

Decision guide for the Mac simulation. Each provider column describes a reference design or capability from its documentation. The last column records the Cloud Frame decision. These are architectural comparisons. No provider has been connected or benchmarked.

## 1. Architecture documentation

| AWS | Azure | Google Cloud | Cloud Frame |
|---|---|---|---|
| The [AWS Well-Architected Framework](https://docs.aws.amazon.com/wellarchitected/latest/framework/welcome.html) provides questions and practices for reviewing workload trade-offs. | The [Azure Well-Architected Framework](https://learn.microsoft.com/en-us/azure/well-architected/) organizes decisions around reliability, security, cost optimization, operational excellence and performance efficiency. | The [Google Cloud Well-Architected Framework](https://cloud.google.com/architecture/framework) includes cross-cutting perspectives alongside its pillars. | Use [the solution design](SOLUTION_ARCHITECTURE.md) and v0.3 traceability register. Record a workload owner, failure boundary, recovery evidence, capacity budget and cost for each proposed expansion. |

**Review example.** A larger Academy cohort may increase grading traffic without increasing certificate traffic. Before splitting grading, compare the latency improvement and isolation benefit with extra database connections, operational cost, personal data exposure and release overhead. Keep the current design if no bottleneck is measured.

## 2. Microservice expansion

| AWS | Azure | Google Cloud | Cloud Frame |
|---|---|---|---|
| [ECS Service Auto Scaling](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/service-auto-scaling.html) adjusts the desired task count of a service, including target tracking. | [Container Apps scaling](https://learn.microsoft.com/en-us/azure/container-apps/scale-app) uses rules and per-revision replica bounds, with KEDA for event-driven scaling. | [Cloud Run autoscaling](https://cloud.google.com/run/docs/about-instance-autoscaling) considers CPU and request concurrency. Instance limits help protect downstream systems. | The 30 workspaces have independent local release selections. Review the constrained API first. Keep an explicit PostgreSQL connection budget. No automatic replicas or cloud deployment. |

**Example.** If Library requests slow down while Compute remains healthy, inspect library query plans and pool wait. Only test another read replica of the API after identifying a CPU or concurrency constraint. A second API instance cannot remove contention on a database lock. The current socket layout supports one process per name. Adding replicas requires instance-specific addresses, readiness-aware balancing and a drain procedure.

## 3. Database sharding

| AWS | Azure | Google Cloud | Cloud Frame |
|---|---|---|---|
| [Aurora PostgreSQL Limitless Database](https://docs.aws.amazon.com/AmazonRDS/latest/AuroraUserGuide/limitless.html) distributes data across a DB shard group. | The [Azure Sharding pattern](https://learn.microsoft.com/en-us/azure/architecture/patterns/sharding) describes horizontal partitions and choosing a routing strategy. It is guidance, not a managed product. | [Spanner data distribution](https://cloud.google.com/spanner/docs/schema-and-data-model) uses key ranges called splits that can change in response to size and load. | Keep one PostgreSQL writer and scoped schemas today. Test project locality in a virtual bucket model. A host belongs to exactly one capacity authority. |

**Evidence.** The [synthetic drill](SOLUTION_ARCHITECTURE.md#71-synthetic-sharding-drill) put 32.35% of projects and 66.17% of demand on one cell. Measure load, lock contention and remaining capacity before moving buckets. Provider-managed distribution does not resolve application-level quota or duplicate reservation errors. Require stale-route rejection and a tested reverse migration.

## 4. Department monitoring

| AWS | Azure | Google Cloud | Cloud Frame |
|---|---|---|---|
| The [X-Ray trace map](https://docs.aws.amazon.com/xray/latest/devguide/xray-console-servicemap.html) shows relationships across traced requests. | [Application Insights Application Map](https://learn.microsoft.com/en-us/azure/azure-monitor/app/app-map) organizes distributed components so operators can investigate bottlenecks and failures. | [Cloud Monitoring service monitoring](https://cloud.google.com/monitoring/service-monitoring) links service-level indicators to objectives. | The operator dashboard groups services by accountable department. It shows per-process evidence. Dependency traces, historical objectives and burn-rate alerts remain future work. |

**Operator workflow.** Open Monitoring, select a department, then filter by health or capacity review. A missing socket means that the process cannot be reached. Check whether split mode is running. A degraded process returned metrics but failed readiness. Confirm readiness before interpreting scaling advice. Do not sum gateway and downstream calls or average service percentiles.

The dashboard refreshes every 30 seconds while open. The SRE API shares one snapshot for five seconds to limit duplicate probes. The display uses resident memory, cumulative requests and 5xx counts since process start, and p95/p99 over up to 512 completed requests. Probe traffic is excluded. Report and worker processes need job duration and queue metrics before their scaling can be judged. No sample means unknown.

The first review rule requires 50 samples and flags p95 at or above 300 ms. A cumulative error ratio of at least 1% takes precedence. These are provisional screening rules. They do not establish sustained saturation. Compare endpoint budgets and time windows, then check CPU, queue depth and database waits. No dashboard control changes infrastructure.

## 5. Validation and release confidence

| AWS | Azure | Google Cloud | Cloud Frame |
|---|---|---|---|
| [AWS Fault Injection Service](https://docs.aws.amazon.com/fis/latest/userguide/what-is.html) runs controlled experiments with stop conditions. | [Azure Chaos Studio](https://learn.microsoft.com/en-us/azure/chaos-studio/chaos-studio-overview) supports controlled resilience testing. | [Cloud Deploy verification](https://cloud.google.com/deploy/docs/verify-deployment) uses verification jobs to test a rollout. This covers a different part of release validation from fault injection. | Disposable schemas, private sockets and synthetic workloads test service isolation, rollback, delayed delivery and access denial. A local package pass alone cannot authorize a production release. |

**Acceptance test.** Drop one simulated peer, confirm its department reports the failure while other rows remain available, restore it and verify readiness. Deny operator data to ordinary users, clear the dashboard on logout and verify unavailable measurements stay blank. A future multi-host drill needs explicit stop conditions, protected recovery media, rehearsed restore and separate approval.
