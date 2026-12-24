# Ligar o login e a nuvem (Supabase)

Este guia vai do zero até entrar no Zera Edital com a mesma conta no computador e no celular. Não precisa saber programar.

O painel do Supabase é em inglês; os nomes dos botões aparecem aqui **como estão na tela**. Eles foram conferidos em dezembro de 2026 na documentação e no código do painel, mas podem mudar de lugar com o tempo.

**Como vai funcionar:** cada pessoa entra com e-mail e senha. O app não envia e-mail nenhum: o envio gratuito do Supabase é de só 2 por hora, por isso a confirmação por e-mail fica desligada. Quando todos tiverem conta, você fecha a porta para novos cadastros.

## Parte 1: criar o projeto

1. Abra https://supabase.com/dashboard e crie sua conta (dá para entrar com o GitHub).
2. Se ele pedir para criar uma **organização**, dê qualquer nome e escolha o plano **Free**.
3. Clique em **New project** e preencha:
   - **Nome do projeto:** `zera-edital`, por exemplo.
   - **Database Password:** gere uma senha forte e guarde. É a senha do banco, não a do app. Ninguém vai digitá-la no Zera Edital.
   - **Region:** escolha a região específica **South America (São Paulo)**. Não dá para trocar depois. Se aparecer só "Americas", procure a lista de regiões específicas.
   - **Enable Data API:** deixe **ligado**. O app precisa dele.
4. Confirme a criação e espere alguns minutos até o projeto ficar pronto.

## Parte 2: criar as tabelas

5. No menu da esquerda, abra **SQL Editor** e comece uma consulta nova.
6. Abra o arquivo [`supabase/esquema.sql`](../supabase/esquema.sql), copie **tudo**, cole no editor e clique em **Run**.
   - Se aparecer um aviso de operação perigosa, pode confirmar: o arquivo recria as regras de segurança, sem apagar dados.
   - O certo é terminar sem mensagem de erro em vermelho. Pode rodar de novo quando quiser.

É esse arquivo que impede uma pessoa de ver os dados da outra. Não pule este passo.

## Parte 3: configurar o login

7. No menu da esquerda, abra **Authentication** e depois **Sign In / Providers**.
8. Em **User Signups**, deixe assim e clique em **Save changes**:
   - **Allow new users to sign up:** ligado (por enquanto).
   - **Confirm email:** **desligado**.
   - **Allow anonymous sign-ins:** desligado.
9. Na mesma página, confira se o provedor **Email** está ativado. Nas opções dele, deixe desligadas **Secure password change** e a exigência da senha atual para trocar de senha. Em **Minimum password length**, coloque **8**, o mesmo mínimo do app.

**Site URL (opcional):** fica em **Authentication → URL Configuration** e só serve para links enviados por e-mail, que este app não usa. Se quiser deixar certo, coloque `https://anderson-gustavox.github.io/Controle-Estudos/`.

## Parte 4: ligar o app ao projeto

10. Descubra a **URL do projeto** pelo endereço do navegador. Com o projeto aberto no painel, ele é parecido com `https://supabase.com/dashboard/project/abcdefgh`. O código depois de `/project/` é o do seu projeto, e a URL dele é `https://abcdefgh.supabase.co` (troque `abcdefgh` pelo seu código).
    - O botão **Connect** pode mostrar opções de MCP e um prompt para copiar. Não precisa de nada disso: pode fechar.
11. Vá em **Settings → API Keys** e copie a **Publishable key**, que começa com `sb_publishable_`.

| Chave | Pode ir no app? |
|---|---|
| `sb_publishable_...` | **Sim.** Foi feita para ficar pública. |
| `anon` (antiga, começa com `eyJ`) | Funciona, mas o Supabase pretende aposentá-la no início de 2027. Prefira a de cima. |
| `sb_secret_...` | **NUNCA.** Ignora as regras de segurança e dá acesso aos dados de todos. |
| `service_role` (antiga, também começa com `eyJ`) | **NUNCA.** Mesmo problema. |

12. Abra `js/config.js` e preencha entre as aspas:

    ```js
    export const SUPABASE_URL = 'https://abcdefgh.supabase.co';
    export const SUPABASE_KEY = 'sb_publishable_...';
    ```

    Este arquivo vai para o GitHub, que é público. Com a chave *publishable* não há problema. Se um dia uma chave secreta for publicada por engano, apague-a em **Settings → API Keys**: tirar do arquivo não basta, porque o GitHub guarda o histórico.

## Parte 5: testar e criar as contas

13. **No computador:** abra o app (`iniciar.bat`), toque em **Criar conta** e crie a sua. Se havia dados neste navegador, o app oferece levá-los para a conta.
14. Confira no painel, em **Authentication → Users**: seu e-mail deve estar na lista.
15. **Publique** a mudança do `js/config.js` no GitHub e espere alguns minutos.
16. **No celular:** abra https://anderson-gustavox.github.io/Controle-Estudos/ e toque em **Entrar**, com o mesmo e-mail e senha. Seus dados devem aparecer.
17. Mande o endereço para as pessoas do teste e peça que cada uma crie a própria conta.

## Parte 6: fechar novos cadastros

18. Quando todos tiverem conta, volte em **Authentication → Sign In / Providers**, desligue **Allow new users to sign up** e clique em **Save changes**. Quem já tem conta continua entrando.

**Para incluir alguém depois:** em **Authentication → Users**, clique em **Add user → Create new user**, preencha e-mail e senha, deixe **Auto confirm user?** marcado e clique em **Create user**. Passe a senha à pessoa e peça que ela troque no menu da conta. Contas criadas assim usam o começo do e-mail como nome.

## Alguém esqueceu a senha

O botão **Send password recovery** do painel depende de e-mail e o app não tem a tela para receber esse link, então não use. Você define uma senha provisória:

1. Abra o **SQL Editor** e cole o comando abaixo, trocando a senha e o e-mail (ele aparece **duas vezes**):

   ```sql
   -- desconecta todos os aparelhos da conta
   delete from auth.sessions
   where user_id = (select id from auth.users where email = 'pessoa@exemplo.com');

   -- define a senha provisória
   update auth.users
   set encrypted_password = extensions.crypt('SenhaProvisoria123', extensions.gen_salt('bf'))
   where email = 'pessoa@exemplo.com'
   returning email;
   ```

2. Clique em **Run**. O resultado deve mostrar o e-mail da pessoa. Se vier vazio, o e-mail está errado (use letras minúsculas).
3. Passe a senha provisória e peça que ela entre e use **menu da conta → Trocar senha**.
4. Apague a consulta do editor, para a senha não ficar guardada ali.

Esse comando é usado pela comunidade, mas não faz parte do passo a passo oficial do Supabase. Teste uma vez com uma conta de teste.

> **Cuidado:** não exclua o usuário para "resetar" a senha. Excluir a conta apaga também os dados de estudo dela.

## Alguém entrou na conta de outra pessoa

- **Se a pessoa ainda consegue entrar:** use **menu da conta → Trocar senha**. Isso também desconecta os outros aparelhos.
- **Se ela não consegue mais entrar:** siga a seção acima, "Alguém esqueceu a senha".
- **Se só perdeu ou emprestou um aparelho:** use **menu da conta → Sair dos outros aparelhos**.

Um aparelho desconectado ainda pode ter acesso por até 1 hora, e a cópia dos dados que já estava nele continua lá.

## Alguém apagou dados sem querer

O banco guarda como os dados de cada pessoa estavam antes da primeira alteração do dia, nos últimos 14 dias com uso. Para voltar a um desses dias, rode no **SQL Editor**, trocando o e-mail e a data:

```sql
update public.dados_usuario u
set dados = h.dados, versao = u.versao + 1, gravacao = null
from public.dados_historico h join auth.users a on a.id = h.user_id
where u.user_id = h.user_id and a.email = 'pessoa@exemplo.com' and h.dia = '2026-12-20'
returning a.email;
```

O que foi feito depois daquela data se perde: peça antes um **Exportar backup** à pessoa. Os aparelhos recebem a mudança na próxima sincronização. Para ver as datas que existem, abra a tabela `dados_historico` no **Table Editor**.

## Limites do plano grátis

Conferidos em https://supabase.com/pricing em dezembro de 2026:

| Item | Limite |
|---|---|
| Projetos ativos | 2 |
| Pessoas que entram por mês | 50.000 |
| Banco de dados | 500 MB |
| Tráfego de saída | 5 GB (mais 5 GB em cache) |
| Cópia de segurança automática | **não tem** |

Para 6 pessoas sobra bastante. Como o Supabase não faz backup nesse plano, use de vez em quando **menu da conta → Exportar backup**.

### Pausa por falta de uso

Um projeto grátis com pouca atividade por **7 dias** pode ser pausado. O Supabase avisa por e-mail cerca de uma semana antes. Com alguém usando o app conectado durante a semana, isso não costuma acontecer.

Com o projeto pausado, quem já entrou continua usando o app no próprio aparelho, mas nada sincroniza e ninguém consegue fazer login.

**Para reativar:** abra https://supabase.com/dashboard, escolha a organização e o projeto pausado, clique em **Resume project** e confirme. Você tem até **1 ano** depois da pausa para fazer isso.

## Problemas comuns

| O que aparece | O que fazer |
|---|---|
| "O projeto está exigindo confirmação por e-mail" ou "Esta conta está presa na confirmação" | Desligue **Confirm email** (passo 8). Contas criadas antes disso continuam presas: em **Authentication → Users**, exclua essa conta (ela nunca entrou, então não tem dados) e crie de novo. |
| "O cadastro de novas contas está desativado" | É o efeito do passo 18. Crie a conta pelo painel ou ligue a opção por um momento. |
| "O Supabase recusou a chave do app" | Copie de novo a URL e a chave para `js/config.js`. As duas precisam ser do mesmo projeto. |
| "A chave em js/config.js é SECRETA" | Você copiou a chave errada. Apague-a no painel e use a `sb_publishable_`. |
| "As tabelas não existem no Supabase" | Rode `supabase/esquema.sql` (passo 6). |
| "A nuvem está fora do ar ou o projeto está pausado" | Veja no painel se o projeto está pausado e reative. |
| "Muitas tentativas seguidas" | Espere cerca de 5 minutos. |
| Mudou o `js/config.js` e nada mudou no celular | Espere a publicação terminar e feche e abra o app. |
| Trocou a senha e o outro aparelho pediu login | É esperado: trocar a senha desconecta os outros aparelhos. |

## Fontes

[Preços](https://supabase.com/pricing) · [Pausa de projetos](https://supabase.com/docs/guides/platform/free-project-pausing) · [Chaves](https://supabase.com/docs/guides/api/api-keys) · [Configuração do login](https://supabase.com/docs/guides/auth/general-configuration) · [Senhas](https://supabase.com/docs/guides/auth/passwords) · [Limites de tentativas](https://supabase.com/docs/guides/auth/rate-limits) · [Regiões](https://supabase.com/docs/guides/platform/regions)
