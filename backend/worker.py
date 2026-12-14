"""Run Buyora's durable simulation worker as a separate process."""

import asyncio
import logging

from prometheus_client import start_http_server
from sqlalchemy.orm import sessionmaker

from app.core.config import Settings
from app.db.session import create_db_engine
from app.services.ai.jobs import worker_loop as optional_worker_loop
from app.services.observability import configure_logging, refresh_queue_metrics
from app.services.simulation_worker import worker_loop


async def serve() -> None:
    settings = Settings()
    configure_logging()
    engine = create_db_engine(settings)
    factory = sessionmaker(bind=engine, expire_on_commit=False)
    metrics_server = None
    metrics_task = None
    if settings.metrics_enabled:
        metrics_server, _ = start_http_server(
            settings.worker_metrics_port, addr=settings.worker_metrics_host
        )

        async def refresh_metrics():
            while True:
                try:
                    await asyncio.to_thread(refresh_queue_metrics, factory)
                except Exception as error:
                    logging.getLogger(__name__).warning(
                        "queue_metrics_refresh_failed",
                        extra={
                            "event_fields": {"exception_type": type(error).__name__}
                        },
                    )
                await asyncio.sleep(15)

        metrics_task = asyncio.create_task(refresh_metrics())
    tasks = [asyncio.create_task(worker_loop(factory, settings))]
    if settings.phase2_ai_enabled:
        tasks.append(asyncio.create_task(optional_worker_loop(factory, settings)))
    try:
        await asyncio.gather(*tasks)
    finally:
        if metrics_task:
            metrics_task.cancel()
            await asyncio.gather(metrics_task, return_exceptions=True)
        for task in tasks:
            task.cancel()
        await asyncio.gather(*tasks, return_exceptions=True)
        engine.dispose()
        if metrics_server:
            metrics_server.shutdown()


def main() -> None:
    try:
        asyncio.run(serve())
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
