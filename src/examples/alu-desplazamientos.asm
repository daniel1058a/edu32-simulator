; ALU: desplazamientos lógicos y aritmético (C = bit expulsado)
; SHL: 0x8001 << 1 = 0x0002, C=1
; SHR: 0x0002 >> 1 = 0x0001, C=0
; SAR: 0x8000 >>a 1 = 0xC000, C=0, N=1
        LDA v1
        SHL #1
        STA r1
        LDA r1
        SHR #1
        STA r2
        LDA v3
        SAR #1
        STA r3
        HLT
v1:     .word 32769
r1:     .word 0
r2:     .word 0
v3:     .word 32768
r3:     .word 0
