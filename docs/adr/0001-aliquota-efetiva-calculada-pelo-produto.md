# Alíquota efetiva do Simples calculada pelo produto

A calculadora oficial do Simples, no endpoint que aceita NFS-e (`nao-assistido`), não calcula a alíquota efetiva: quem chama informa as alíquotas efetivas por anexo e o Fator R. Decidimos que o produto calcula essas alíquotas, de forma determinística, a partir da receita bruta dos últimos 12 meses e da folha informadas pelo usuário, com as tabelas da LC 123/2006, e mostra o resultado ao lado da alíquota do extrato do DAS para conferência. É uma exceção explícita à regra "todo valor tributário vem da calculadora oficial": vale só para a alíquota efetiva, e os valores de CBS, IBS e base de cálculo continuam vindo da calculadora.

## Considered Options

- Buscar a alíquota no PGDAS-D pela API paga do SERPRO (Integra Contador): custo por consulta e contrato antes de validar o produto.
- O usuário digita a alíquota do extrato: atrito todo mês e erro de digitação sem conferência. Mantida só como conferência.
