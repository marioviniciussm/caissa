# Caíssa

Seu treinador de xadrez pessoal. O nome vem de Caíssa, a deusa do xadrez. Analisa suas partidas do Chess.com com o Stockfish, explica cada lance, mostra onde você mais erra e monta treinos com os seus erros.

Agora ela é um site: abre no computador e no celular, sem instalar nada. Cada pessoa entra com a conta Google, e só entra quem estiver liberado.

## Como funciona por dentro

- **O site** fica no Firebase Hosting (grátis), num endereço tipo `https://seu-projeto.web.app`.
- **O login** é com a conta Google. Só entram os e-mails que você liberar na página **Conta e acesso**.
- **Perfis, análises e treino** ficam no Firestore (o banco de dados do Firebase), separados por conta. Ninguém vê os dados de outra pessoa.
- **As partidas** vêm direto do Chess.com pro navegador e ficam guardadas em cada aparelho. Num aparelho novo, elas baixam de novo sozinhas.
- **O Stockfish** roda no próprio navegador (no celular também). Nada de .exe, .bat ou Python.

## Publicar a Caíssa (uma vez só)

Você precisa de uma conta Google e do repositório da Caíssa no GitHub.

### 1. Criar o projeto no Firebase

1. Entre em **console.firebase.google.com** e clique em **Criar projeto**. Dê um nome (ex: `caissa-mario`). O Google Analytics pode ficar desligado.
2. Anote o **ID do projeto** (aparece embaixo do nome, ex: `caissa-mario` ou `caissa-mario-1a2b3`).
3. Na página inicial do projeto, clique no ícone **</>** (Adicionar app da Web). Dê um nome e confirme. Não precisa copiar o código que aparece: a Caíssa pega essa configuração sozinha.

### 2. Ligar o login com Google

1. No menu da esquerda: **Criação** → **Authentication** → **Vamos começar**.
2. Aba **Método de login** → **Google** → **Ativar** → escolha seu e-mail de suporte → **Salvar**.

### 3. Criar o banco de dados

1. **Criação** → **Firestore Database** → **Criar banco de dados**.
2. Escolha o local `southamerica-east1 (São Paulo)` e o **modo de produção**.
3. Abra a aba **Regras**, apague tudo, cole o conteúdo do arquivo `firestore.rules` e clique em **Publicar**. Sempre que esse arquivo mudar numa versão nova, cole de novo.

O administrador (quem libera os outros e-mails) está definido no `firestore.rules` e no `web/nuvem.js` (linha `ADMINS`). Já vem com o e-mail do Mário. Pra trocar, mude nos dois lugares.

### 4. Publicar o site pelo GitHub (sem instalar nada)

1. No arquivo `.firebaserc`, troque `COLOQUE-AQUI-O-ID-DO-PROJETO` pelo ID do projeto do passo 1.
2. No Firebase: ⚙️ **Configurações do projeto** → **Contas de serviço** → **Gerar nova chave privada**. Baixa um arquivo .json.
3. No GitHub, no repositório da Caíssa: **Settings** → **Secrets and variables** → **Actions** → **New repository secret**.
   - Nome: `FIREBASE_SERVICE_ACCOUNT`
   - Valor: abra o .json no Bloco de Notas, copie tudo e cole aqui.
4. Envie os arquivos pro GitHub (Commit + Push na branch `main`). A aba **Actions** do GitHub mostra a publicação. Em 1 ou 2 minutos o site está no ar em `https://ID-DO-PROJETO.web.app`.

Depois, apague o .json da chave do seu PC. Ele dá acesso ao projeto.

Toda vez que você atualizar a Caíssa (trocar os arquivos e dar Push), ela se publica sozinha.

> Outro jeito, se preferir a linha de comando no PC de casa: `npx firebase-tools login` e depois `npx firebase-tools deploy` dentro da pasta da Caíssa. Esse comando também publica as regras do banco.

## Publicar pelo GitHub Pages (alternativa)

Dá pra deixar o site no GitHub Pages em vez do Firebase Hosting. O login e o banco continuam no Firebase (passos 1 a 3 acima). Fica num endereço tipo `https://seu-usuario.github.io/caissa/`.

1. No GitHub: **Settings** → **Pages** → **Build and deployment** → **Source**: escolha **GitHub Actions**. (Não use "Deploy from a branch": os arquivos do site ficam na pasta `web`, e aí dá erro 404.)
2. No Firebase: ⚙️ **Configurações do projeto** → **Geral** → **Seus apps** → app da Web → **Configuração do SDK** → **Config**. Copie os valores pro arquivo `web/firebase-config.json` (apiKey, authDomain, projectId, storageBucket, messagingSenderId, appId).
3. No Firebase: **Authentication** → **Configurações** → **Domínios autorizados** → **Adicionar domínio** → `seu-usuario.github.io`.
4. Envie pro GitHub. A aba **Actions** mostra a publicação ("Publicar no GitHub Pages").

Diferenças pro Firebase Hosting:
- O GitHub Pages grátis exige repositório **público**. Tudo que está no repositório fica visível, inclusive a pasta `dados/` da versão antiga, se ela estiver lá. A configuração do Firebase pode ficar pública sem problema: quem protege os dados são as regras do banco.
- Na primeira visita, a Caíssa recarrega a página uma vez sozinha (é o que liga o Stockfish com vários núcleos lá).
- No iPhone com o app na Tela de Início, o login pode falhar em alguns casos. No Firebase Hosting isso não acontece.

## Liberar quem pode entrar

1. Entre na Caíssa com a sua conta (a do administrador).
2. Menu do perfil → **Conta e acesso** → **Quem pode entrar**.
3. Digite o e-mail da conta Google da pessoa e clique em **Liberar**.
4. Mande o endereço da Caíssa pra ela. Ela entra com o Google e cria os próprios perfis.

Remover alguém tira o acesso na hora. Os dados dela continuam guardados, caso você libere de novo.

Quem não está liberado vê uma tela avisando que o e-mail ainda não tem acesso.

## Amigos

A seção **Amigos** mostra quem mais usa a Caíssa. Clique num perfil pra ver:

- **Partidas**: a lista de partidas dele, com a precisão das que ele já analisou. Abrindo uma partida, você vê a revisão completa (resumo, momentos-chave, explicação de cada lance). O treinador fala "você", mas ali é o seu amigo.
- **Relatório**: o mesmo relatório que você tem, só que dele.

Partida de amigo sem análise? Dá pra analisar na hora, só pra ver. Essa análise não fica salva na conta dele.

Ninguém consegue mudar nada de outra pessoa: as regras do banco só deixam **ler** as análises dos amigos. Em **Conta e acesso** → **O que os amigos veem**, você escolhe quais perfis seus aparecem (dá pra esconder o perfil da Anna, por exemplo). Um amigo só aparece na lista depois de entrar na Caíssa pelo menos uma vez.

Se você remover o acesso de alguém, ele some da lista de amigos também.

## Novidades e versões novas

Quando sai uma versão nova, quem abre a Caíssa vê uma janela **O que há de novo** com as mudanças. Quem já está com ela aberta recebe um aviso embaixo da tela com o botão **Atualizar**. As novidades também ficam no menu do perfil → **Novidades**.

Pra publicar uma versão nova com notas:

1. Abra `web/versao.json`.
2. Suba o número em `"versao"` (ex: de `2.1.0` pra `2.2.0`).
3. Adicione um bloco no começo de `"notas"` com a mesma versão, a data, um título e a lista do que mudou.
4. Envie pro GitHub. A publicação acontece sozinha.

## Usar no celular

Abra o endereço da Caíssa no navegador do celular e entre com a mesma conta.

- **Android (Chrome)**: menu **⋮** → **Instalar app** (ou **Adicionar à tela inicial**).
- **iPhone (Safari)**: **Compartilhar** → **Adicionar à Tela de Início**.

Ela vira um ícone na tela, abre em tela cheia e funciona como um app.

A análise roda no celular também, só que mais devagar e gastando bateria. Dica: analise as partidas no computador e use o celular pra revisar e treinar. As análises aparecem nos dois.

## Avisos do andamento

Deixou partidas analisando? Ligue **Me avisar do andamento** (em Partidas, no quadro da análise) ou em **Conta e acesso** → **Avisos da análise**. O navegador pede permissão na primeira vez.

- Uma notificação mostra o andamento ("3 de 20 analisadas") e vai sendo atualizada, sem fazer barulho.
- Quando termina, chega o aviso "Análise pronta". Tocar nele abre a Caíssa.
- O título da aba mostra a contagem, tipo `(3/20) Partidas`, e o ícone do app instalado ganha um número com quantas faltam.
- O download de partidas também avisa quando termina, se a Caíssa não estiver na frente.

No celular, a análise só anda com a Caíssa aberta na tela (o celular para apps em segundo plano). Por isso, enquanto analisa, a tela fica ligada (dá pra desligar isso em Conta e acesso). No computador, pode deixar a aba aberta atrás de outras janelas. No iPhone, as notificações só funcionam com a Caíssa adicionada à Tela de Início (iOS 16.4 ou mais novo).

## Trazer os dados da versão antiga

Se você usava a Caíssa no PC (a que abria pelo iniciar.py), dá pra trazer tudo:

1. No computador, entre na Caíssa nova.
2. **Conta e acesso** → **Trazer dados da versão antiga** → **Escolher a pasta dados**.
3. Escolha a pasta `dados` da versão antiga.

Vêm os perfis, as partidas, as análises e o treino. Se o perfil já existir (mesmo usuário do Chess.com), os dados entram nele. Pode repetir sem medo: nada é duplicado.

## Como usar

No computador, o menu fica na lateral (a setinha recolhe ele). No celular, as seções ficam numa barra embaixo, como num app.

- **Partidas** (página inicial): rating atual, uma visão geral que dá pra recolher (o que a Caíssa notou e o andamento da análise) e a lista de partidas com filtros. Escolha quantas mostrar (10, 25, 50, 100 ou todas) e use Mostrar mais ou Mostrar menos.
- **Relatório**: pontos fortes e fracos, evolução do rating e da precisão, em que fase e com quanto tempo no relógio você mais erra, erros que se repetem (com link pra cada posição), aberturas e como as partidas terminam.
- **Treino**: exercícios feitos com os seus próprios erros (veja abaixo).
- **Aparência**: 29 tabuleiros (escuros e claros, lisos e com textura), brilho do tabuleiro pra jogar de noite, 3 cores pro app (Caíssa, Noite vermelha e Grafite), 11 conjuntos de peças, 5 conjuntos de som e o que mostrar na tela.

Saiu de uma partida pra mexer em outra coisa? O atalho **Continuar partida** no menu volta exatamente no lance onde você parou.

Na primeira vez, crie um perfil com seu nome e usuário do Chess.com. As partidas baixam sozinhas. Pra trocar de perfil, clique no seu nome (no celular, na bolinha com a inicial, no canto de cima). No mesmo menu fica **Conta e acesso**.

## Análise

- Roda **em segundo plano**: dá pra navegar à vontade que ela continua. O andamento aparece no rodapé do menu.
- **Analisar sozinho o que falta** (na visão geral de Partidas): com isso ligado, a Caíssa analisa tudo que falta sempre que estiver aberto.
- **Qualidade da análise** (na visão geral de Partidas): Rápida (profundidade 12), Normal (15) ou Profunda (18).

## Revisando uma partida

- **O treinador** (o cavalo da Caíssa) explica cada lance olhando a posição: como estava a partida, o que o lance fez, por que falhou (ameaça ignorada, peça solta, garfo, cravada, ataque descoberto, mate, bispo bloqueado, tempo perdido na abertura) e o que o melhor lance resolvia. Também diz em que **abertura e variante** você está, quando o lance é de teoria e quando a partida sai dela. As setas vermelhas no tabuleiro mostram a ameaça. A cara dele muda conforme o lance.
- **Melhor lance**: joga o melhor lance e a continuação no tabuleiro.
- **O que acontece**: mostra como o adversário castiga o erro.
- **Aba Resumo** (abre primeiro): o treinador conta como foi a partida (a abertura, o lance que decidiu, a fase em que você jogou melhor e pior, rei e relógio), os momentos-chave (clique pra ir até eles), a tabela de lances de cada tipo e a precisão por fase. **Começar a revisão** leva pro seu primeiro momento importante.
- **Resumo em cima da lista de lances**: precisão e quantos lances de cada tipo cada um fez. Clique num número (ex: erros graves) pra ver a lista desses lances e pular direto pra eles; a lista de lances destaca só esses.
- **Seus erros ◀ ▶** (ao lado das abas) ou as teclas E e [ ]: pula pro seu erro seguinte ou anterior.
- **Lista de lances**: ícone da peça, marca do erro, tempo gasto em cada lance e divisões por fase (Abertura, Meio-jogo, Final).
- O painel da direita tem altura fixa: o texto da treinadora rola dentro do balão e a lista não se mexe quando você troca de lance.
- **Tentar de novo**: você tenta achar o lance certo na mesma posição.
- **Arraste as peças** pra testar qualquer ideia. A aba **Motor** mostra a avaliação e as melhores linhas. Esc volta pra partida.
- Embaixo do tabuleiro: virar, diminuir e aumentar o tabuleiro, **modo teatro** (esconde o menu e aumenta o tabuleiro; o botão Menu abre o menu por cima, sem sair do teatro), **tela cheia** e o **painel rápido de aparência** (tema, peças, brilho, sons).
- Teclado: ← → passam os lances, Home e End vão pro início e pro fim, E ou ] vai pro próximo erro seu e [ pro anterior, F vira o tabuleiro, T liga o modo teatro, + e − mudam o tamanho, Esc sai do que estiver aberto.

Como os lances são marcados (pela chance de vitória que você perdeu, nas mesmas faixas que o Chess.com divulga):

| Marca | Quando |
| --- | --- |
| !! Brilhante | o melhor lance (ou quase) e ainda entrega material |
| ★ Melhor | o lance que o motor escolheu |
| ≡ Livro | lance de teoria da abertura |
| ! Ótimo | perdeu menos de 2% |
| ✓ Bom | 2% a 5% |
| ?! Imprecisão | 5% a 10% |
| ? Erro | 10% a 20% |
| ✕ Chance perdida | o adversário tinha acabado de errar (ou havia mate) e você não aproveitou |
| ?? Erro grave | 20% ou mais |

A precisão da partida usa o método do Lichess: a média dos lances, pesando mais os momentos tensos, junto com uma média que pune os erros grandes. O Chess.com usa uma fórmula própria que não é pública, então os números ficam parecidos, mas não iguais.

Análises antigas são reclassificadas sozinhas quando você abre a Caíssa, sem rodar o Stockfish de novo.

O Stockfish roda dentro do navegador (versão WebAssembly). Não tem .exe, então o bloqueio do Windows no PC do trabalho não afeta.

## Treino

Os exercícios saem das suas partidas analisadas. Tem três tipos:

- **Seus erros**: a posição de antes de uma imprecisão, erro ou erro grave seu. Ache o lance melhor.
- **Mates**: xeques-mates que apareceram nas suas partidas. Os que você deixou passar, os que você achou e os que o adversário tinha contra você (aí você joga pelo lado dele).
- **Aberturas**: o momento em que você saiu da teoria. Ache o lance que os livros jogam. Qualquer lance de livro vale.

Como treinar:

- **Treino do dia**: 10 posições. Primeiro as revisões do dia, depois as novas, misturando as habilidades.
- **Habilidades**: Achar o golpe, Ver o perigo, Achar o mate, Aberturas, Contar as trocas e Melhorar a posição. Cada uma tem nível e XP (de primeira vale 10, com ajuda 4, posição dominada mais 20). Dá pra filtrar pela fase e treinar só um tipo de erro ou só uma abertura. No Relatório, o botão **Treinar** ao lado de cada erro que se repete leva direto pra ele.
- **Golpes e mates pedem a sequência**: você joga até o fim e o outro lado responde sozinho.
- **Outros lances bons valem**: se o seu lance for tão bom quanto o da análise, o Stockfish confere e conta como certo.
- **Dica** (tecla D): a primeira diz o tema, a segunda marca a peça que se mexe. **Mostrar resposta** joga a solução.
- **A lição** depois de cada posição: a solução lance a lance em palavras, por que ela funciona (com o nome do padrão de mate, quando tem), o que aconteceu na partida e uma regra pra levar pro próximo jogo. **Ver o erro** e **Ver a solução** mostram as duas linhas no tabuleiro.
- **Revisão espaçada**: acertou de primeira, a posição volta cada vez mais tarde (3, 7, 14 e depois 30 dias). Errou ou usou dica, volta amanhã. Com 3 acertos seguidos ela fica dominada.
- **Progresso**: meta de 10 posições por dia, dias seguidos, nível geral, calendário de atividade, desempenho por tipo de desafio e 13 medalhas.

## Onde ficam os dados

- **Na sua conta (Firestore)**: perfis, análises e progresso do treino. Aparecem em qualquer aparelho onde você entrar.
- **Em cada aparelho**: as partidas baixadas do Chess.com, uma cópia das análises (pra abrir rápido) e as preferências de aparência.

Cada análise é guardada compactada. Um perfil com 500 partidas analisadas ocupa uns 5 a 10 MB.

## Limites do plano grátis do Firebase

O plano grátis (Spark) não pede cartão e sobra pra uso pessoal e de alguns amigos:

- 1 GB de dados guardados (dá pra dezenas de milhares de análises)
- 50 mil leituras e 20 mil gravações por dia
- 10 GB de transferência do site por mês

A Caíssa guarda uma cópia das análises em cada aparelho e só busca o que mudou, então quase não gasta leitura no dia a dia. A primeira vez num aparelho novo lê todas as análises de uma vez.

## Testar no PC antes de publicar

Sem o Firebase, a Caíssa abre em "modo local": tudo fica só no navegador, sem login. Pra ver assim, rode na pasta da Caíssa:

```
python testar-local.py
```

e abra `http://127.0.0.1:5055`. (Isso é só pra testar. Quem usa não precisa disso.)

## Bibliotecas usadas (pasta web/lib)

- Stockfish 19 lite (stockfish.js), GPL-3
- chessground (tabuleiro do Lichess), GPL-3
- chess.js (regras do xadrez), BSD-2
- Firebase JS SDK (login e banco de dados), Apache-2.0
- Peças: conjuntos livres do Lichess (ver web/lib/pecas/LICENCAS.txt)
- Sons: Madeira é da própria Caíssa; os outros são do Lichess, AGPL (ver web/sons/LICENCAS.txt)
- Fontes: Bricolage Grotesque e Figtree, OFL
- Tabuleiros com textura: gerados pela própria Caíssa
- Nomes das aberturas: github.com/lichess-org/chess-openings, domínio público (CC0)

## Etapas

- [x] 1. Perfis, download e armazenamento local
- [x] 2. Análise com Stockfish e tabuleiro
- [x] 3. Estatísticas e gráficos (Relatório)
- [x] 4. Padrões de erro e treino com posições próprias
- [ ] 5. Mini tutoriais
- [x] Versão web: login com Google, acesso por e-mail, dados na nuvem e app no celular
- [x] Amigos e aviso de versão nova
