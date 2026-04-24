from __future__ import annotations

import json
import socket
from dataclasses import dataclass
from typing import Any, Protocol
from urllib import error, request

from pydantic import ValidationError

from parser_contracts import LlmNormalizedQuestion


class OpenRouterTransportError(RuntimeError):
    def __init__(
        self, message: str, *, status_code: int | None = None, retryable: bool = False
    ) -> None:
        super().__init__(message)
        self.status_code = status_code
        self.retryable = retryable


class OpenRouterInvalidJsonError(RuntimeError):
    pass


class OpenRouterSchemaError(RuntimeError):
    pass


@dataclass(frozen=True, slots=True)
class OpenRouterProviderRequest:
    model: str
    prompt: str
    candidate_input: str
    timeout_seconds: int
    max_retries: int


@dataclass(frozen=True, slots=True)
class OpenRouterProviderArtifacts:
    request_payload: dict[str, Any]
    response_payload: dict[str, Any]


@dataclass(frozen=True, slots=True)
class OpenRouterProviderResult:
    normalized_question: LlmNormalizedQuestion
    artifacts: OpenRouterProviderArtifacts


class OpenRouterHttpClient(Protocol):
    def post_json(
        self,
        *,
        base_url: str,
        api_key: str,
        payload: dict[str, Any],
        timeout_seconds: int,
    ) -> dict[str, Any]: ...


class UrllibOpenRouterHttpClient:
    def post_json(
        self,
        *,
        base_url: str,
        api_key: str,
        payload: dict[str, Any],
        timeout_seconds: int,
    ) -> dict[str, Any]:
        req = request.Request(
            f"{base_url.rstrip('/')}/chat/completions",
            data=json.dumps(payload).encode("utf-8"),
            method="POST",
            headers={
                "Authorization": f"Bearer {api_key}",
                "Content-Type": "application/json",
            },
        )
        try:
            with request.urlopen(req, timeout=timeout_seconds) as response:
                return {
                    "status_code": response.status,
                    "headers": dict(response.headers.items()),
                    "body": json.loads(response.read().decode("utf-8")),
                }
        except error.HTTPError as exc:
            detail = exc.read().decode("utf-8", errors="replace")
            retryable = exc.code == 429 or 500 <= exc.code < 600
            raise OpenRouterTransportError(
                f"OpenRouter request failed: {exc.code} {detail}",
                status_code=exc.code,
                retryable=retryable,
            ) from exc
        except (error.URLError, TimeoutError, socket.timeout) as exc:
            raise OpenRouterTransportError(
                f"OpenRouter request failed: {exc}", retryable=True
            ) from exc


class OpenRouterLlmNormalizationProvider:
    provider_name = "openrouter"

    def __init__(
        self,
        *,
        base_url: str,
        api_key: str,
        client: OpenRouterHttpClient | None = None,
    ) -> None:
        self.base_url = base_url.rstrip("/")
        self.api_key = api_key
        self.client = client or UrllibOpenRouterHttpClient()

    def normalize_candidate(
        self, provider_request: OpenRouterProviderRequest
    ) -> OpenRouterProviderResult:
        payload = {
            "model": provider_request.model,
            "messages": [
                {
                    "role": "user",
                    "content": (
                        f"{provider_request.prompt.rstrip()}\n\n"
                        f"INPUT:\n{provider_request.candidate_input.strip()}\n"
                    ),
                }
            ],
            "response_format": {"type": "json_object"},
        }

        attempts = provider_request.max_retries + 1
        last_error: Exception | None = None
        last_response: dict[str, Any] | None = None

        for attempt in range(1, attempts + 1):
            try:
                response = self.client.post_json(
                    base_url=self.base_url,
                    api_key=self.api_key,
                    payload=payload,
                    timeout_seconds=provider_request.timeout_seconds,
                )
                last_response = response
                content = _extract_message_content(response.get("body") or {})
                parsed_json = json.loads(content)
                normalized_question = LlmNormalizedQuestion.model_validate(parsed_json)
                return OpenRouterProviderResult(
                    normalized_question=normalized_question,
                    artifacts=OpenRouterProviderArtifacts(
                        request_payload=payload,
                        response_payload={
                            "status_code": response.get("status_code"),
                            "headers": response.get("headers") or {},
                            "body": response.get("body") or {},
                            "parsed_json": parsed_json,
                        },
                    ),
                )
            except json.JSONDecodeError:
                last_error = OpenRouterInvalidJsonError("OpenRouter response was not valid JSON")
                if attempt >= attempts:
                    break
            except OpenRouterTransportError as exc:
                last_error = exc
                if not exc.retryable or attempt >= attempts:
                    break
            except ValidationError as exc:
                last_error = OpenRouterSchemaError(
                    f"OpenRouter response failed schema validation: {exc}"
                )
                break

        assert last_error is not None
        if last_response is not None and isinstance(
            last_error, (OpenRouterInvalidJsonError, OpenRouterSchemaError)
        ):
            setattr(last_error, "response_payload", last_response)
        raise last_error


def _extract_message_content(body: dict[str, Any]) -> str:
    choices = body.get("choices") or []
    if not choices:
        raise OpenRouterInvalidJsonError("OpenRouter response did not include choices")
    message = choices[0].get("message") or {}
    content = message.get("content")
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        text_parts = []
        for item in content:
            if isinstance(item, str):
                text_parts.append(item)
            elif isinstance(item, dict) and item.get("type") == "text":
                text_parts.append(str(item.get("text") or ""))
        combined = "".join(text_parts).strip()
        if combined:
            return combined
    raise OpenRouterInvalidJsonError("OpenRouter response did not include a text content message")
