# Seeds

Seeds são opcionais e nunca fazem parte da reconstrução de produção.

O arquivo histórico `seed_fake_profiles.sql` não é compatível com o schema atual e não deve
ser executado. Novos seeds de desenvolvimento devem ficar nesta pasta, ser idempotentes e
usar apenas dados fictícios.