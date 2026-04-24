import json
import sys

from parser_cli.parse_job import (
    build_cli_payload,
    build_job_id,
    compute_document_sha256,
    persist_parse_job,
    utc_now_iso,
)
from parser_extractor import (
    ExtractorConfigurationError,
    ExtractorRuntimeConfig,
    UnsupportedExtractorError,
    build_extractor,
)
from parser_normalizer import normalize_canonical_document

USAGE = (
    "Usage: python -m parser_cli.main <pdf-path> [--extractor=<name>]\n"
    "Supported extractors: legacy_pymupdf_text, azure_document_intelligence"
)


def main() -> int:
    if len(sys.argv) < 2:
        raise SystemExit(USAGE)

    file_path = sys.argv[1]
    requested_extractor = _parse_extractor_arg(sys.argv[2:])

    runtime_config = ExtractorRuntimeConfig.from_env()

    try:
        extractor = build_extractor(config=runtime_config, requested_name=requested_extractor)
    except (UnsupportedExtractorError, ExtractorConfigurationError) as exc:
        raise SystemExit(str(exc)) from exc

    started_at = utc_now_iso()
    document_sha256 = compute_document_sha256(file_path)
    job_id = build_job_id(file_path, document_sha256=document_sha256, started_at=started_at)
    extract_result = extractor.extract(file_path, job_id=job_id)
    parsed = normalize_canonical_document(extract_result.canonical_document)
    completed_at = utc_now_iso()
    parse_job, _normalized_path = persist_parse_job(
        file_path=file_path,
        output_root=runtime_config.output_root,
        job_id=job_id,
        document_sha256=document_sha256,
        extract_result=extract_result,
        parsed_document=parsed,
        started_at=started_at,
        completed_at=completed_at,
    )
    sys.stdout.write(json.dumps(build_cli_payload(parsed, parse_job)))
    return 0


def _parse_extractor_arg(args: list[str]) -> str | None:
    for arg in args:
        if arg.startswith("--extractor="):
            return arg.split("=", 1)[1]
    return None


if __name__ == "__main__":
    raise SystemExit(main())
