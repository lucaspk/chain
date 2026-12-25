Ritmo: especificação de interface
Para implementar as telas exatamente como no canvas. Valores em px CSS. Fonte: Figtree (400, 500, 600, 700), com line-height: normal salvo indicação. Ícones SVG com viewBox 24×24, traço 1,7, pontas e junções arredondadas, sem preenchimento. Alturas marcadas com ≈ resultam do conteúdo: não as fixe.
Cores
Token	Claro	Escuro	Uso
--bg	#F7F9F8	#0F1A17	fundo e campos
--card	#FFFFFF	#172520	cartões, botões, modal
--ink	#15201C	#EDF5F1	texto principal
--muted	#56645E	#9DB0A7	texto secundário
--line	#DCE4E0	#2B3D36	bordas e elos vazios
--sel	#E3F1EA	#203A30	item selecionado
--warn	#9A5200	#F2B45C	aviso de falha ontem
--go	#14734C	#5FD3A2	botão principal (modal)
--on	#FFFFFF	#0F1A17	texto sobre --go
--scrim	#8A948F	#060B09	fundo atrás do modal
Cores dos hábitos, iguais nos dois temas: água #1E88C8, exercício #E0662B, leitura #8062D6, alimentação #1F9D6B, sono #C2528B.
Hoje, mobile (390×844)
Elemento	Dimensões e estilo
Área principal	padding 24 topo, 16 laterais; ocupa o espaço acima da navegação; largura útil 358
Logo	ícone 22×22, gap 8, texto 18/700
Botão +	44×44, círculo, borda 1 --line, fundo --card, texto 24; alinhado à direita do logo
Título Hoje	28, negrito; margem 14 acima, 0 abaixo
Data	13, --muted; margem inferior 12
Cartão do hábito	largura 358, altura ≈97; padding 10 × 12; raio 16; fundo --card; 8 entre cartões
Linha superior	flex, gap 10, centralizada na vertical
Ícone do hábito	22×22, na cor do hábito
Coluna de texto	flexível (≈240)
Nome com ›	15/600; padding 2 × 0; › em --muted
Quando e onde	12, --muted
Mensagem	12; margem superior 3; --muted ou --warn
Área do check	largura 52
Botão check	48×48, círculo, borda 2 na cor do hábito; check 22×22
Linha da corrente	flex, gap 12; margem superior 4
Corrente	flexível (≈266), altura 20; 8 dias em colunas iguais (≈33)
Bloco da sequência	largura 56, alinhado à direita; número 20/700 (line-height 1), “dias” 12 --muted
Restaurar arquivados	altura mínima 44; 13/500 --muted; só aparece se houver arquivados
Navegação inferior	padding 6 topo, 14 base; borda superior 1 --line; space-around; altura ≈78
Item da navegação	largura mínima 64; padding 10 × 12; ícone 20×20; gap 3; texto 12; ativo 600 --ink, inativo 500 --muted
Hoje, desktop (1280×800)
Elemento	Dimensões e estilo
Barra lateral	largura 208 (inclui borda direita 1); padding 28 × 16; gap 6
Logo	ícone 22×22, gap 8, 18/700; padding 0 12 24
Item do menu	padding 10 × 12; raio 10; ícone 20×20; gap 12; 15; ativo 600 com fundo --sel, inativo 500 --muted
Área principal	padding 32 × 40; largura útil 992
Cabeçalho	título 32 negrito; data 14 --muted; margem inferior 20
Botão Novo hábito	altura 44; padding 0 × 20; raio 22; borda 1; fundo --card; 14/600
Linha do hábito	altura 124; borda superior 1; gap 20; centralizada na vertical
Ícone do hábito	28×28
Coluna de texto	largura 270; nome 17/600; quando e onde 13; mensagem 13 com margem superior 6
Corrente	flexível (≈494), altura 20; 15 dias em colunas iguais (≈33)
Bloco da sequência	largura 68, à direita; número 28/700, “dias” 12
Botão check	48×48 dentro de área de 52
Corrente (mobile e desktop)
Estado do dia	Elo
Cumprido	círculo 18, preenchido, borda 2 na cor do hábito
Falhou ou pausado	círculo 8, borda 2 --line, sem preenchimento
Hoje pendente	círculo 18, borda 2 tracejada na cor do hábito
Ligação entre dois dias cumpridos seguidos: barra de altura 6, na cor do hábito, do centro de um elo ao centro do outro. O diâmetro inclui a borda (box-sizing: border-box).
Ações do hábito
Tocar no nome troca a mensagem pelos botões Pausar (ou Retomar) e Arquivar: altura mínima 32, padding 0 × 14, raio 16, borda 1 --line, fundo --card, 13/600, margem 2 no topo e 8 à direita.
Modal Novo hábito
Elemento	Mobile	Desktop
Posição	folha colada na base	centralizado
Largura	390 (100%)	520
Raio	24 só no topo	20
Padding (topo, lados, base)	14, 16, 24	20, 28, 24
Quando e Onde	empilhados, gap 10	lado a lado, gap 10
Elemento interno	Dimensões e estilo
Espaço entre blocos	14
Título	22 negrito
Fechar (×)	44×44, sem borda, 26, --muted
Rótulo de campo	13/600; “(opcional)” em 400 --muted
Campo	altura 44; margem superior 5; padding 0 × 12; raio 10; borda 1 --line; fundo --bg; texto 15
Título Quando e onde	15/700; margem inferior 8
Prévia da frase	12, --muted; margem superior 6
Rótulo Ícone	13/600; margem inferior 6
Grade de ícones	6 colunas iguais, 2 linhas, gap 8
Botão de ícone	altura 44; raio 12; borda 2; ícone 22×22; selecionado: borda --go e fundo --sel
Criar hábito	largura 100%, altura 48; raio 24; fundo --go; 16/700 --on; desativado: opacidade 0,55
Texto de ajuda	12, centralizado, --muted; margem superior 6