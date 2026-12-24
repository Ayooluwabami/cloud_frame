# M0 kit authoring checks

23 December 2026.

- Collector statically reviewed for explicit property selection, no network requests, no configuration-changing commands and no administrator requirement.
- Output uses a new uniquely named local JSON file with CreateNew semantics; existing reports are not overwritten.
- Optional query failures are recorded as unavailable, with raw provider errors excluded from the report. Missing values are explicitly unknown.
- Serial numbers, hostname, accounts, MAC/IP addresses, product keys, user-file listings and Wi-Fi secrets are not selected.
- Workboard checked for unique IDs, dependency references and honest evidence status. Documentation links and required kit files checked.
- Windows PowerShell is not installed in the authoring environment. No PowerShell parser/runtime test or Windows hardware execution was performed. First execution on Laptop A is pending.
- No real hardware suitability, capacity, disk health, network isolation or backup/restore claim is made.
