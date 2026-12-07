import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator, model_validator

PASSWORD_MIN = 12
PASSWORD_MAX = 128


def normalise_email(value: str) -> str:
    return value.strip().lower()


class PasswordRules(BaseModel):
    email: EmailStr
    password: str = Field(min_length=PASSWORD_MIN, max_length=PASSWORD_MAX)

    @field_validator("email")
    @classmethod
    def lower_email(cls, value: str) -> str:
        return normalise_email(value)

    @model_validator(mode="after")
    def password_not_email(self):
        local = self.email.split("@")[0]
        lowered = self.password.lower()
        if lowered == self.email or (len(local) >= 4 and local in lowered):
            raise ValueError("Password must not contain your email address")
        return self


class RegisterRequest(PasswordRules):
    organization_name: str = Field(min_length=2, max_length=120)
    full_name: str = Field(min_length=1, max_length=120)


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(max_length=PASSWORD_MAX)  # no policy hints at login

    @field_validator("email")
    @classmethod
    def lower_email(cls, value: str) -> str:
        return normalise_email(value)


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    expires_in: int


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    organization_id: uuid.UUID
    email: str
    full_name: str
    role: str
    is_active: bool
    last_login_at: datetime | None
    created_at: datetime


class OrganizationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    name: str
    slug: str
    created_at: datetime


class MeResponse(BaseModel):
    user: UserOut
    organization: OrganizationOut
