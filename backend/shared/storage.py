from datetime import timedelta
from minio import Minio
from minio.error import S3Error
from .settings import settings


class StorageClient:
    def __init__(self) -> None:
        self.client = Minio(
            settings.MINIO_ENDPOINT,
            access_key=settings.MINIO_ACCESS_KEY,
            secret_key=settings.MINIO_SECRET_KEY,
            secure=settings.MINIO_SECURE,
        )
        self.bucket = settings.MINIO_BUCKET

    def ensure_bucket(self) -> None:
        if not self.client.bucket_exists(self.bucket):
            self.client.make_bucket(self.bucket)

    def upload_file(self, object_name: str, file_path: str, content_type: str = "application/octet-stream") -> None:
        self.ensure_bucket()
        self.client.fput_object(
            self.bucket,
            object_name,
            file_path,
            content_type=content_type,
        )

    def get_object_bytes(self, object_name: str) -> bytes:
        response = self.client.get_object(self.bucket, object_name)
        try:
            return response.read()
        finally:
            response.close()
            response.release_conn()

    def object_exists(self, object_name: str) -> bool:
        try:
            self.client.stat_object(self.bucket, object_name)
            return True
        except S3Error:
            return False

    def list_objects(self, prefix: str) -> list[str]:
        return [obj.object_name for obj in self.client.list_objects(self.bucket, prefix=prefix, recursive=True)]

    def presigned_get_url(self, object_name: str, expires_seconds: int = 900) -> str:
        return self.client.presigned_get_object(
            self.bucket,
            object_name,
            expires=timedelta(seconds=expires_seconds),
        )


storage_client = StorageClient()
