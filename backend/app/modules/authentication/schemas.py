from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field


class OtpRequestSchema(BaseModel):
    phone_number: str = Field(..., min_length=7, max_length=20)


class OtpVerifySchema(BaseModel):
    phone_number: str = Field(..., min_length=7, max_length=20)
    code: str = Field(..., min_length=6, max_length=6, pattern=r"^\d{6}$")


class TokenResponse(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"
    # True only on the sign-in that created the account (verify); always false on refresh.
    is_new_account: bool = False


class RefreshRequest(BaseModel):
    refresh_token: str


class OtpRequestResponse(BaseModel):
    message: str
    expires_in_seconds: int
    # "sms" when the SMS provider accepted the code. Never says whether a copy went to the
    # account's saved email (that would reveal which numbers have an account). "email" is kept in
    # the type so older apps still parse the answer.
    channels: list[Literal["sms", "email"]] = ["sms"]
