; ALU: desbordamiento con signo (V) y negativo (N)
; 32767 + 1 = -32768 (0x8000), V=1, N=1, C=0, Z=0
        LDA max
        ADD #1
        HLT
max:    .word 32767
