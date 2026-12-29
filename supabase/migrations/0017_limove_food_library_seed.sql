-- 0017: LIMOVE — categorias e alimentos iniciais da biblioteca (valores reais por porção de referência)
-- Fonte: TACO — Tabela Brasileira de Composição de Alimentos, 4ª edição (2011).
-- Valores por 100 g (ou 100 ml para leite). O nutricionista pode cadastrar, editar, fotografar e arquivar.
-- Nenhum valor foi estimado ou inventado; fibras não informadas ficam nulas.
-- A carga é idempotente: só insere alimentos cujo nome ainda não existe.

insert into public.food_categories (name, slug, description, sort_order) values
  ('Carboidratos', 'carboidratos', 'Arroz, batatas, mandioca, pães e tubérculos', 1),
  ('Proteínas', 'proteinas', 'Carnes, aves, ovos e peixes', 2),
  ('Gorduras', 'gorduras', 'Azeites, oleaginosas e gorduras', 3),
  ('Frutas', 'frutas', 'Frutas frescas e polpas', 4),
  ('Verduras e legumes', 'vegetais', 'Verduras, legumes e hortaliças', 5),
  ('Laticínios', 'laticinios', 'Leites, iogurtes e queijos', 6),
  ('Cereais e grãos', 'cereais', 'Aveia, arroz integral e cereais', 7),
  ('Leguminosas', 'leguminosas', 'Feijões, lentilhas e grão-de-bico', 8),
  ('Açúcares e doces', 'acucares', 'Açúcar, mel e adoçantes', 9)
on conflict (slug) do nothing;

insert into public.foods (
  name, category_id, reference_portion, reference_unit,
  calories_kcal, protein_g, carbs_g, fat_g, fiber_g, source_name, status, is_seed
)
select v.name, c.id, v.rp, v.ru, v.kcal, v.prot, v.carb, v.fat, v.fiber,
       'TACO — Tabela Brasileira de Composição de Alimentos, 4ª ed. (2011)', 'active'::public.record_status, true
from (values
  ('Arroz branco cozido', 'carboidratos', 100, 'g', 128, 2.5, 28.1, 0.2, 1.6),
  ('Arroz integral cozido', 'cereais', 100, 'g', 124, 2.6, 25.8, 1.0, 2.7),
  ('Feijão carioca cozido', 'leguminosas', 100, 'g', 76, 4.8, 13.6, 0.5, 8.5),
  ('Lentilha cozida', 'leguminosas', 100, 'g', 93, 6.3, 16.3, 0.5, 7.9),
  ('Peito de frango grelhado', 'proteinas', 100, 'g', 159, 32.0, 0, 2.5, 0),
  ('Patinho bovino moído cozido', 'proteinas', 100, 'g', 219, 35.9, 0, 7.3, 0),
  ('Ovo de galinha cozido', 'proteinas', 100, 'g', 146, 13.3, 0.6, 9.5, 0),
  ('Ovo de galinha frito', 'proteinas', 100, 'g', 240, 15.6, 1.2, 18.6, 0),
  ('Leite integral', 'laticinios', 100, 'ml', 61, 3.2, 4.7, 3.3, 0),
  ('Iogurte natural integral', 'laticinios', 100, 'g', 61, 3.5, 4.7, 3.3, 0),
  ('Iogurte natural desnatado', 'laticinios', 100, 'g', 41, 4.1, 5.8, 0.3, 0),
  ('Queijo minas frescal', 'laticinios', 100, 'g', 264, 17.4, 3.2, 20.2, 0),
  ('Queijo mussarela', 'laticinios', 100, 'g', 330, 22.6, 3.0, 25.2, 0),
  ('Aveia em flocos', 'cereais', 100, 'g', 394, 13.9, 66.6, 8.5, 9.1),
  ('Pão francês', 'carboidratos', 100, 'g', 300, 8.0, 58.6, 3.1, 2.3),
  ('Pão de forma integral', 'cereais', 100, 'g', 253, 9.4, 49.9, 3.7, 6.9),
  ('Batata doce cozida', 'carboidratos', 100, 'g', 77, 0.6, 18.4, 0.1, 2.2),
  ('Batata inglesa cozida', 'carboidratos', 100, 'g', 52, 1.2, 11.9, 0.1, 1.3),
  ('Mandioca cozida', 'carboidratos', 100, 'g', 125, 0.6, 30.1, 0.3, 1.6),
  ('Banana prata', 'frutas', 100, 'g', 98, 1.3, 26.0, 0.1, 2.0),
  ('Banana nanica', 'frutas', 100, 'g', 92, 1.4, 23.8, 0.1, 1.9),
  ('Maçã com casca', 'frutas', 100, 'g', 56, 0.3, 15.2, 0.2, 1.3),
  ('Mamão papaia', 'frutas', 100, 'g', 40, 0.5, 10.4, 0.1, 1.0),
  ('Laranja pera', 'frutas', 100, 'g', 37, 1.0, 8.9, 0.1, 0.8),
  ('Morango', 'frutas', 100, 'g', 30, 0.9, 6.8, 0.3, 1.7),
  ('Abacate', 'frutas', 100, 'g', 96, 1.2, 6.0, 8.4, 6.3),
  ('Açaí polpa congelada', 'frutas', 100, 'g', 58, 0.8, 6.2, 3.9, null),
  ('Azeite de oliva extra virgem', 'gorduras', 100, 'g', 884, 0, 0, 100, 0),
  ('Amendoim torrado', 'gorduras', 100, 'g', 544, 22.5, 20.3, 43.9, 8.0),
  ('Castanha-de-caju torrada', 'gorduras', 100, 'g', 570, 18.5, 29.1, 46.3, 3.7),
  ('Tomate cru', 'vegetais', 100, 'g', 15, 1.1, 3.1, 0.2, 1.2),
  ('Brócolis cozido', 'vegetais', 100, 'g', 25, 2.1, 4.4, 0.5, 3.4),
  ('Cenoura crua', 'vegetais', 100, 'g', 34, 1.3, 7.7, 0.2, 3.2),
  ('Alface crespa crua', 'vegetais', 100, 'g', 11, 1.3, 1.8, 0.2, 1.8),
  ('Açúcar refinado', 'acucares', 100, 'g', 387, 0, 99.5, 0, 0),
  ('Mel de abelha', 'acucares', 100, 'g', 309, 0.4, 84.0, 0, null)
) as v(name, category_slug, rp, ru, kcal, prot, carb, fat, fiber)
join public.food_categories c on c.slug = v.category_slug
where not exists (select 1 from public.foods f where lower(f.name) = lower(v.name));
