import asyncio
import re
import psycopg2
from telethon import TelegramClient
from datetime import datetime
import os
from dotenv import load_dotenv
import aiohttp
import aiofiles
from pathlib import Path

# Загружаем переменные окружения
load_dotenv()

# Конфигурация PostgreSQL
DB_CONFIG = {
    'dbname': 'beer-description',
    'user': 'postgres',
    'password': 'ertyUI123',
    'host': 'localhost',
    'port': '5432'
}

# Конфигурация Telegram API
API_ID = 1434050
API_HASH = '49b3fe1da1a5eb8e649dc28efff5a9b9'
PHONE_NUMBER = '+79934279989'

# ID канала "Пивной архив" (закрытый, без username)
CHANNEL_ID = -1001526287946

# Папка для сохранения изображений
IMAGES_FOLDER = 'beer_images'

# Регулярные выражения для парсинга
PATTERNS = {
    'price_volume': r'≈(\d+)₽\s+за\s+([\d.]+)',
}

class BeerArchiveParser:
    def __init__(self):
        self.client = None
        self.conn = None
        self.create_images_folder()
        self.init_database()
    
    def create_images_folder(self):
        """Создание папки для изображений"""
        Path(IMAGES_FOLDER).mkdir(exist_ok=True)
        print(f"📁 Папка для изображений: {IMAGES_FOLDER}")
    
    def init_database(self):
        """Инициализация подключения к БД"""
        try:
            self.conn = psycopg2.connect(**DB_CONFIG)
            self.conn.autocommit = True
            self.create_table()
            print("✅ Подключение к базе данных установлено")
        except Exception as e:
            print(f"❌ Ошибка подключения к БД: {e}")
            raise
    
    def create_table(self):
        """Создание таблицы с полем для пути к изображению"""
        with self.conn.cursor() as cur:
            cur.execute("""
                CREATE TABLE IF NOT EXISTS beer_reviews (
                    id SERIAL PRIMARY KEY,
                    name VARCHAR(500) NOT NULL,
                    description TEXT,
                    price DECIMAL(10, 2),
                    volume DECIMAL(5, 2),
                    appearance_score SMALLINT DEFAULT 0 CHECK (appearance_score >= 0 AND appearance_score <= 5),
                    aroma_score SMALLINT DEFAULT 0 CHECK (aroma_score >= 0 AND aroma_score <= 4),
                    taste_score SMALLINT DEFAULT 0 CHECK (taste_score >= 0 AND taste_score <= 5),
                    aftertaste_score SMALLINT DEFAULT 0 CHECK (aftertaste_score >= 0 AND aftertaste_score <= 5),
                    image_path VARCHAR(500),  -- путь к сохраненному изображению
                    telegram_message_id BIGINT UNIQUE,
                    telegram_date TIMESTAMP WITH TIME ZONE,
                    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
                    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
                )
            """)
            
            # Создаем функцию для триггера
            cur.execute("""
                CREATE OR REPLACE FUNCTION update_updated_at_column()
                RETURNS TRIGGER AS $$
                BEGIN
                    NEW.updated_at = CURRENT_TIMESTAMP;
                    RETURN NEW;
                END;
                $$ language 'plpgsql';
            """)
            
            # Создаем триггер
            cur.execute("""
                DROP TRIGGER IF EXISTS update_beer_reviews_updated_at ON beer_reviews;
                CREATE TRIGGER update_beer_reviews_updated_at
                    BEFORE UPDATE ON beer_reviews
                    FOR EACH ROW
                    EXECUTE FUNCTION update_updated_at_column();
            """)
            
            # Индексы для быстрого поиска
            cur.execute("CREATE INDEX IF NOT EXISTS idx_beer_reviews_name ON beer_reviews(name)")
            cur.execute("CREATE INDEX IF NOT EXISTS idx_beer_reviews_telegram_id ON beer_reviews(telegram_message_id)")
            
            print("✅ Таблица beer_reviews готова")
    
    async def connect_telegram(self):
        """Подключение к Telegram"""
        self.client = TelegramClient('beer_archive_session', API_ID, API_HASH)
        await self.client.start(phone=PHONE_NUMBER)
        print("✅ Подключение к Telegram установлено")
    
    async def download_image(self, message, message_id):
        """
        Скачивание изображения из сообщения
        Возвращает путь к сохраненному файлу или None
        """
        if not message.photo and not (message.document and message.document.mime_type.startswith('image/')):
            return None
        
        try:
            # Создаем имя файла на основе ID сообщения и даты
            date_str = message.date.strftime('%Y%m%d')
            filename = f"beer_{date_str}_{message_id}.jpg"
            filepath = os.path.join(IMAGES_FOLDER, filename)
            
            # Проверяем, не скачан ли уже файл
            if os.path.exists(filepath):
                print(f"🖼️ Изображение {filename} уже существует")
                return filepath
            
            # Скачиваем файл
            print(f"📥 Скачивание изображения для поста {message_id}...")
            await self.client.download_media(message, filepath)
            
            # Проверяем, что файл действительно скачался
            if os.path.exists(filepath) and os.path.getsize(filepath) > 0:
                print(f"✅ Изображение сохранено: {filename}")
                return filepath
            else:
                print(f"⚠️ Файл {filename} пустой или не создан")
                return None
                
        except Exception as e:
            print(f"❌ Ошибка при скачивании изображения для поста {message_id}: {e}")
            return None
    
    def parse_post(self, text):
        """
        Парсинг текста поста на составляющие
        Возвращает словарь с данными или None, если нет цены
        """
        if not text:
            return None
        
        lines = text.strip().split('\n')
        if not lines:
            return None
        
        # Ищем цену и объем во всем тексте
        price_volume_match = re.search(PATTERNS['price_volume'], text)
        
        if not price_volume_match:
            # Если нет цены в нужном формате, пропускаем пост
            return None
        
        price = float(price_volume_match.group(1))
        volume = float(price_volume_match.group(2))
        
        # Название - первая непустая строка
        name = lines[0].strip()
        
        # Описание - всё, что между названием и ценой
        description_lines = []
        price_line_found = False
        
        for line in lines[1:]:
            # Если нашли строку с ценой, останавливаемся
            if '≈' in line and '₽' in line:
                price_line_found = True
                break
            
            # Добавляем непустые строки в описание
            if line.strip():
                description_lines.append(line.strip())
        
        # Если не нашли строку с ценой среди строк, ищем вхождение паттерна в строке
        if not price_line_found:
            # Просто собираем все строки до конца как описание
            description_lines = []
            for line in lines[1:]:
                if line.strip():
                    description_lines.append(line.strip())
        
        description = ' '.join(description_lines) if description_lines else ''
        
        # Очищаем описание от лишних пробелов
        description = re.sub(r'\s+', ' ', description).strip()
        
        return {
            'name': name,
            'description': description,
            'price': price,
            'volume': volume
        }
    
    def save_to_database(self, data, message_id, message_date, image_path=None):
        """Сохранение поста в базу данных с путем к изображению"""
        try:
            with self.conn.cursor() as cur:
                # Проверяем, есть ли уже такой пост
                cur.execute(
                    "SELECT id FROM beer_reviews WHERE telegram_message_id = %s",
                    (message_id,)
                )
                if cur.fetchone():
                    print(f"⏭️ Пост {message_id} уже существует, пропускаем")
                    return False
                
                # Вставляем новый пост с путем к изображению
                cur.execute("""
                    INSERT INTO beer_reviews 
                    (name, description, price, volume, image_path, telegram_message_id, telegram_date)
                    VALUES (%s, %s, %s, %s, %s, %s, %s)
                    RETURNING id
                """, (
                    data['name'],
                    data['description'],
                    data['price'],
                    data['volume'],
                    image_path,
                    message_id,
                    message_date
                ))
                
                new_id = cur.fetchone()[0]
                image_status = f"с изображением {os.path.basename(image_path)}" if image_path else "без изображения"
                print(f"✅ Сохранен пост {message_id} (ID в БД: {new_id}): {data['name']} ({image_status})")
                return True
        except Exception as e:
            print(f"❌ Ошибка при сохранении поста {message_id}: {e}")
            return False
    
    async def parse_channel(self, channel_id=None, limit=None):
        """
        Парсинг канала
        :param channel_id: ID канала (если None, используем CHANNEL_ID)
        :param limit: Максимальное количество постов (None - все)
        """
        if not self.client:
            await self.connect_telegram()
        
        # Используем переданный ID или ID из конфига
        target_id = channel_id if channel_id else CHANNEL_ID
        
        try:
            # Получаем сущность канала
            channel = await self.client.get_entity(target_id)
            print(f"\n📱 Канал: {channel.title}")
            print(f"📊 Режим: {'все сообщения' if limit is None else f'последние {limit} сообщений'}")
            print("=" * 60)
            
            # Счетчики
            total = 0
            saved = 0
            skipped_no_price = 0
            skipped_no_text = 0
            images_downloaded = 0
            
            # Проходим по всем сообщениям
            async for message in self.client.iter_messages(channel, limit=limit):
                total += 1
                
                if not message.text:
                    skipped_no_text += 1
                    continue
                
                # Парсим пост
                data = self.parse_post(message.text)
                
                if data:
                    # Скачиваем изображение, если есть
                    image_path = await self.download_image(message, message.id)
                    if image_path:
                        images_downloaded += 1
                    
                    # Сохраняем в базу
                    if self.save_to_database(data, message.id, message.date, image_path):
                        saved += 1
                else:
                    skipped_no_price += 1
                
                # Прогресс каждые 10 сообщений
                if total % 10 == 0:
                    print(f"📊 Прогресс: обработано {total} сообщений, сохранено {saved}, изображений: {images_downloaded}")
            
            print(f"\n📊 Итоги парсинга:")
            print(f"   Всего обработано: {total}")
            print(f"   Сохранено в БД: {saved}")
            print(f"   Скачано изображений: {images_downloaded}")
            print(f"   Пропущено (нет текста): {skipped_no_text}")
            print(f"   Пропущено (нет цены): {skipped_no_price}")
            
        except Exception as e:
            print(f"❌ Ошибка при парсинге: {e}")
            import traceback
            traceback.print_exc()
    
    async def close(self):
        """Закрытие соединений"""
        if self.client:
            await self.client.disconnect()
        if self.conn:
            self.conn.close()
        print("🔌 Соединения закрыты")

async def main():
    parser = BeerArchiveParser()
    try:
        print("🍺 Пивной архив - Парсер Telegram канала")
        print("=" * 60)
        
        # Парсим все сообщения
        await parser.parse_channel(limit=None)
        
        # Если хочешь ограничить количество (например, последние 500):
        # await parser.parse_channel(limit=500)
        
    except KeyboardInterrupt:
        print("\n\n👋 Парсинг прерван пользователем")
    except Exception as e:
        print(f"\n❌ Критическая ошибка: {e}")
    finally:
        await parser.close()

# Функция для проверки последних записей в БД
def check_database():
    """Проверка содержимого базы данных"""
    try:
        conn = psycopg2.connect(**DB_CONFIG)
        with conn.cursor() as cur:
            cur.execute("""
                SELECT COUNT(*) as total,
                       COUNT(CASE WHEN price IS NOT NULL THEN 1 END) as with_price,
                       COUNT(CASE WHEN image_path IS NOT NULL THEN 1 END) as with_images,
                       MIN(telegram_date) as oldest,
                       MAX(telegram_date) as newest
                FROM beer_reviews
            """)
            stats = cur.fetchone()
            
            print("\n📊 Статистика базы данных:")
            print(f"   Всего записей: {stats[0]}")
            print(f"   С ценой: {stats[1]}")
            print(f"   С изображениями: {stats[2]}")
            print(f"   Старая запись: {stats[3]}")
            print(f"   Новая запись: {stats[4]}")
            
            # Покажем последние 5 записей с изображениями
            cur.execute("""
                SELECT id, name, price, volume, 
                       CASE WHEN image_path IS NOT NULL THEN '✅' ELSE '❌' END as has_image,
                       telegram_date 
                FROM beer_reviews 
                ORDER BY telegram_date DESC 
                LIMIT 5
            """)
            rows = cur.fetchall()
            
            if rows:
                print("\n🍺 Последние 5 записей:")
                for row in rows:
                    print(f"   {row[0]}. {row[1]} - {row[2]}₽ за {row[3]}л [{row[4]}] ({row[5].strftime('%d.%m.%Y')})")
        
        conn.close()
    except Exception as e:
        print(f"❌ Ошибка при проверке БД: {e}")

if __name__ == "__main__":
    # Запускаем парсер
    asyncio.run(main())
    
    # После парсинга проверяем результат
    check_database()