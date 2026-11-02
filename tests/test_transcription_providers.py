"""Tests for the batch transcription provider seam and its fakes."""

from types import SimpleNamespace

import pytest

from app.services.transcription.base import ProviderJobState
from app.services.transcription.fake_provider import (
    FailingFakeBatchProvider,
    FailingOnSubmitProvider,
    FakeBatchProvider,
)
from app.services.transcription.sarvam_provider import SarvamProvider


def test_fake_batch_provider_completes_after_configured_polls():
    provider = FakeBatchProvider(polls_before_complete=2)
    job_id = provider.submit("gs://b/a.wav")

    assert provider.poll(job_id).state == ProviderJobState.PROCESSING
    assert provider.poll(job_id).state == ProviderJobState.PROCESSING
    assert provider.poll(job_id).state == ProviderJobState.COMPLETED

    segments = provider.fetch_transcript(job_id)
    assert [segment.speaker for segment in segments] == ["Speaker 0", "Speaker 1"]


def test_failing_batch_provider_reports_failed():
    provider = FailingFakeBatchProvider()
    job_id = provider.submit("gs://b/a.wav")

    status = provider.poll(job_id)

    assert status.state == ProviderJobState.FAILED
    assert status.error


def test_failing_on_submit_provider_raises():
    provider = FailingOnSubmitProvider()

    with pytest.raises(RuntimeError):
        provider.submit("gs://b/a.wav")


@pytest.mark.parametrize(
    ("raw_state", "expected"),
    [
        ("Completed", ProviderJobState.COMPLETED),
        ("Failed", ProviderJobState.FAILED),
        ("Running", ProviderJobState.PROCESSING),
        ("Pending", ProviderJobState.PROCESSING),
    ],
)
def test_sarvam_provider_maps_job_state(monkeypatch, raw_state, expected):
    from sarvamai.speech_to_text_job.client import SpeechToTextJobClient

    monkeypatch.setattr(
        "app.services.transcription.sarvam_provider.settings.sarvam_api_key",
        "test-key",
    )
    monkeypatch.setattr(
        SpeechToTextJobClient,
        "get_status",
        lambda self, job_id, **kwargs: SimpleNamespace(job_state=raw_state),
    )

    provider = SarvamProvider()

    assert provider.poll("job-1").state == expected
