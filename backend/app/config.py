from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    database_url: str = "postgresql+psycopg://citysignal:citysignal@localhost:5432/citysignal"

    # 분석 LLM 공급자: openai(저비용 기본) | anthropic
    llm_provider: str = "openai"

    anthropic_api_key: str = ""
    claude_model: str = "claude-haiku-5-5"

    openai_api_key: str = ""
    openai_chat_model: str = "gpt-5.4-mini"
    openai_embed_model: str = "text-embedding-3-small"
    embed_dim: int = 1536

    data_go_kr_key: str = ""
    vworld_key: str = ""

    upload_dir: str = "/data/uploads"
    secret_key: str = "dev-only-change-me"  # 세션 서명 키 (.env 의 SECRET_KEY 로 교체)
    alert_webhook_url: str = ""  # 고위험 이상징후 메신저 경보 (선택)

    @property
    def llm_model_label(self) -> str:
        if self.llm_provider == "openai":
            return self.openai_chat_model if self.openai_api_key else "mock(규칙 기반)"
        return self.claude_model if self.anthropic_api_key else "mock(규칙 기반)"

    @property
    def openai_enabled(self) -> bool:
        return bool(self.openai_api_key)


settings = Settings()
