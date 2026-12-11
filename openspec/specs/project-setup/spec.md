# Project setup

## Purpose

Make a clean checkout verifiable before feature work begins.

## Requirements

### Requirement: Check repository setup

The repository SHALL keep its instructions, workflow, review templates, OpenSpec baseline, verification command, commit checks and CI together.

#### Scenario: A contributor starts work

- **WHEN** the contributor runs `sh scripts/verify.sh` on a clean checkout
- **THEN** setup, strict OpenSpec validation and the project's checks must pass

#### Scenario: Required setup is missing

- **WHEN** the workflow guide is deleted or omitted from the index
- **THEN** verification fails and names the missing path
