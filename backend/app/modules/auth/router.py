"""Register (creates an organization), login, refresh (rotating), logout, me."""

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from fastapi.responses import JSONResponse
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_rate_limiter, get_session, get_settings_dep
from app.core.config import Settings
from app.core.rate_limit import Decision, Limit, RateLimiter
from app.modules.auth import service
from app.modules.auth.deps import CurrentUser
from app.modules.auth.models import Organization
from app.modules.auth.schemas import (
    LoginRequest,
    MeResponse,
    OrganizationOut,
    RegisterRequest,
    TokenResponse,
    UserOut,
)

router = APIRouter(prefix="/auth", tags=["auth"])
Session = Annotated[AsyncSession, Depends(get_session)]
SettingsDep = Annotated[Settings, Depends(get_settings_dep)]
Limiter = Annotated[RateLimiter, Depends(get_rate_limiter)]


def _limits(settings: Settings) -> dict[str, Limit]:
    return {
        "login_ip": Limit("login_ip", settings.login_rate_limit_per_ip, 300),
        "login_account": Limit("login_fail", settings.login_rate_limit_per_account, 900),
        "register_ip": Limit("register_ip", settings.register_rate_limit_per_ip, 3600),
    }


def too_many(decision: Decision) -> HTTPException:
    return HTTPException(
        status.HTTP_429_TOO_MANY_REQUESTS,
        "Too many attempts. Please wait and try again.",
        headers={"Retry-After": str(decision.retry_after)},
    )


def client_ip(request: Request) -> str:
    return request.client.host if request.client else "unknown"


def _set_refresh_cookie(
    response: Response, tokens: service.IssuedTokens, settings: Settings
) -> None:
    response.set_cookie(
        key=settings.refresh_cookie_name,
        value=tokens.refresh_token,
        max_age=settings.refresh_token_days * 24 * 3600,
        httponly=True,  # JavaScript (and so XSS) can't read it
        secure=settings.cookie_secure,
        samesite="strict",
        path=f"{settings.api_prefix}/auth",  # only sent to auth endpoints
    )


def _clear_refresh_cookie(response: Response, settings: Settings) -> None:
    response.delete_cookie(
        key=settings.refresh_cookie_name,
        path=f"{settings.api_prefix}/auth",
        httponly=True,
        secure=settings.cookie_secure,
        samesite="strict",
    )


def _tokens(tokens: service.IssuedTokens) -> TokenResponse:
    return TokenResponse(access_token=tokens.access_token, expires_in=tokens.expires_in)


@router.post("/register", response_model=TokenResponse, status_code=status.HTTP_201_CREATED)
async def register(
    body: RegisterRequest,
    request: Request,
    response: Response,
    session: Session,
    settings: SettingsDep,
    limiter: Limiter,
) -> TokenResponse:
    """Create an organization with the caller as its first org admin, and sign in."""
    if not settings.allow_public_signup:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Public sign-up is disabled")
    decision = await limiter.hit(_limits(settings)["register_ip"], client_ip(request))
    if not decision.allowed:
        raise too_many(decision)
    try:
        user = await service.register_organization(
            session,
            organization_name=body.organization_name,
            full_name=body.full_name,
            email=body.email,
            password=body.password,
            request=request,
        )
    except service.ConflictError as exc:
        raise HTTPException(status.HTTP_409_CONFLICT, str(exc)) from None
    tokens = await service.issue_tokens(session, user, settings)
    await session.commit()
    _set_refresh_cookie(response, tokens, settings)
    return _tokens(tokens)


@router.post("/login", response_model=TokenResponse)
async def login(
    body: LoginRequest,
    request: Request,
    response: Response,
    session: Session,
    settings: SettingsDep,
    limiter: Limiter,
) -> TokenResponse:
    limits = _limits(settings)
    decision = await limiter.hit(limits["login_ip"], client_ip(request))
    if not decision.allowed:
        raise too_many(decision)
    # Checked before the password, so a locked account can't be probed further.
    decision = await limiter.peek(limits["login_account"], body.email)
    if not decision.allowed:
        raise too_many(decision)
    try:
        user = await service.authenticate(
            session, email=body.email, password=body.password, request=request
        )
    except service.AuthError as exc:
        await session.commit()  # keep the failed-login audit record
        await limiter.hit(limits["login_account"], body.email)
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, str(exc)) from None
    tokens = await service.issue_tokens(session, user, settings)
    await session.commit()
    _set_refresh_cookie(response, tokens, settings)
    return _tokens(tokens)


@router.post("/refresh", response_model=TokenResponse, responses={401: {}})
async def refresh(
    request: Request, response: Response, session: Session, settings: SettingsDep
) -> TokenResponse | JSONResponse:
    raw = request.cookies.get(settings.refresh_cookie_name)
    if not raw:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Not signed in")
    try:
        _, tokens = await service.rotate_refresh_token(
            session, raw_token=raw, settings=settings, request=request
        )
    except service.AuthError as exc:
        await session.commit()  # keep reuse-detection revocations and audit records
        failure = JSONResponse(
            status_code=status.HTTP_401_UNAUTHORIZED, content={"detail": str(exc)}
        )
        _clear_refresh_cookie(failure, settings)
        return failure
    await session.commit()
    _set_refresh_cookie(response, tokens, settings)
    return _tokens(tokens)


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
async def logout(
    request: Request, response: Response, session: Session, settings: SettingsDep
) -> Response:
    await service.logout(
        session, raw_token=request.cookies.get(settings.refresh_cookie_name), request=request
    )
    await session.commit()
    _clear_refresh_cookie(response, settings)
    response.status_code = status.HTTP_204_NO_CONTENT
    return response


@router.get("/me", response_model=MeResponse)
async def me(user: CurrentUser, session: Session) -> MeResponse:
    org = await session.get(Organization, user.organization_id)
    return MeResponse(
        user=UserOut.model_validate(user), organization=OrganizationOut.model_validate(org)
    )
