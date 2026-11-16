; ALU: rotaciones (C = bit expulsado)
; ROL: 0x8001 rol 1 = 0x0003, C=1
; ROR: 0x0003 ror 1 = 0x8001, C=1, N=1
        LDA v1
        ROL #1
        STA r1
        LDA r1
        ROR #1
        STA r2
        HLT
v1:     .word 32769
r1:     .word 0
r2:     .word 0
