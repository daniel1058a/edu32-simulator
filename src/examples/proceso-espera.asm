; proceso con espera: se bloquea 3 ticks usando SLEEP (dir. 252) y termina
        LDA #3
        STA 252
        LDA #7
        ADD #1
        STA 250
        HLT
