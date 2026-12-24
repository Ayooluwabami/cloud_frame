# Infrastructure source ownership

Keep infrastructure configuration, templates and reviewed setup scripts in this Mac repository. The initial local PostgreSQL setup is `scripts/local-db.mjs`; its generated state is excluded from Git.

Host provisioning is pending M0-B. Do not create hardware-specific Terraform/Ansible execution or change Windows, firmware or household routing until inventory, backups and the intended change are reviewed. Host-specific addresses, credentials, recovery keys and persistent state are not source files.
