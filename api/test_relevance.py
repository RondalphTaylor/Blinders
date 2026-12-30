"""Offline tests for the standalone proxy, without account/database fixtures."""
import json
from unittest.mock import patch

import httpx
from fastapi.testclient import TestClient

from app.relevance import api

client = TestClient(api, base_url="http://127.0.0.1")
rules = dict(core=["WAL replay"], related=["SQL"], supporting=[], exclusions=[], intent="troubleshooting")


def post(output, endpoint="focus-rules", grounded=False):
    with patch.dict("os.environ", GEMINI_API_KEY="fake", GEMINI_SEARCH_GROUNDING=str(int(grounded))), \
            patch.object(httpx.AsyncClient, "post") as upstream:
        upstream.return_value = httpx.Response(200, request=httpx.Request("POST", "https://example.test"),
            json={"candidates": [{"finishReason": "STOP", "content": {"parts": [{"text": json.dumps(output)}]}}]})
        response = client.post("/youtube/" + endpoint, json={"objective": "Fix replication lag"})
        payload = upstream.call_args.kwargs["json"]
        assert ("tools" in payload) == grounded
        assert ("responseJsonSchema" in payload["generationConfig"]) != grounded
        return response


def test_rules_and_compatibility():
    assert post(rules).json() == rules
    assert post(rules, grounded=True).json() == rules
    assert post({"phrases": ["SQL"]}, "focus-phrases").json() == {"phrases": ["SQL"]}


def test_invalid_rules():
    for invalid in [{}, {"core": []}, {"intent": "unknown"}, {"supporting": ["   "]},
                    {"exclusions": ["x" * 101]}, {"related": [str(i) for i in range(80)]}]:
        assert post({**rules, **invalid} if invalid else {}).status_code == 502
