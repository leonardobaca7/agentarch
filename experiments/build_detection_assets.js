const fs=require('fs');const a=JSON.parse(fs.readFileSync('results/detection_families/analysis.json'));
const rows=a.groups.map(g=>`${g.label} & ${g.referencePositive}/${g.detectedPositive} & ${g.referencePairs}/${g.detectedPairs} & ${g.firstStepMatches}/${g.referencePositive}\\\\`).join('\n');
fs.writeFileSync('paper_assets/detection_families.tex',String.raw`\begin{table}[!t]
\caption{Consistencia por procedencia: etiquetas del anotador automático y detecciones (60 sesiones)}
\label{tab:families}
\centering\scriptsize
\begin{tabular}{lrrr}\hline
Grupo & Ses. ref./det. & Pares ref./det. & Inicio\\\hline
`+rows+String.raw`
\hline\end{tabular}
\par\smallskip\begin{minipage}{\columnwidth}\scriptsize
Prompt: $P_1,P_2,P_3$; respaldo mixto: $M_1$; conducta: $M_2,M_3,\Pi_1,\Pi_2,\Pi_3$. Inicio: coincidencia con el primer paso del grupo. Las sesiones se solapan. Las etiquetas comparten las políticas del monitor. Fuente: elaboración propia.
\end{minipage}
\end{table}
`);
