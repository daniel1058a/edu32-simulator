; ALU: acarreo (C) y resultado cero (Z)
; 65535 + 1 = 0 (0x0000) en 16 bits, C=1, Z=1, N=0, V=0
        LDA all
        ADD #1
        HLT
all:    .word 65535
