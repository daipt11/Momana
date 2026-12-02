docker stop momana
docker rm momana
docker build -t momana .
docker run -d --name momana -p 20128:20128 --env-file .env -v momana-data:/app/data momana